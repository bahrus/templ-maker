# Keeping the seed's shadow root options (`delegatesFocus` and others)

Item 4 of "Still open" in tree-mui's [Chats/TextField.md](../../../../custom-elements/tree-mui/Chats/TextField.md) (gap 9).

Companion chat: [imp-h/Chats/ShadowRootOptions.md](../../../../importing/imp-h/Chats/ShadowRootOptions.md). The two are independent, but both are needed for `tm-text-field`.

---

## Bruce's Ask

(From tree-mui's TextField chat.)

> Can you please add chats to imp-h and templ-maker (folders not yet created) to layout the changes proposed to pass on `shadowrootdelegatesfocus`, so `host.focus()` works.

## Claude's Proposal

**Status:** proposal only. Nothing in the repo has been changed.

### The problem

The seed (the first instance of an element) gets its shadow root in one of two ways:

- **From the parser**, through declarative shadow DOM.
- **From imp-h**, which calls `attachShadow`.

In `onAssigned`, templ-maker copies the seed's shadow root **content** into the template. Every later instance then gets its shadow root in `append()`:

```js
shadowRoot = host.attachShadow({ mode: 'open' });
```

The seed's shadow root **options** aren't kept. So if the seed was parsed from:

```html
<template shadowrootmode="open" shadowrootdelegatesfocus>
```

the seed has `delegatesFocus`, and every other instance doesn't. `host.focus()` then works on the first element of the page and does nothing on the rest. The same applies to `clonable` and `serializable`.

### The proposal

**In `onAssigned`, record the seed's shadow root options on the constructor. In `append()`, pass them to `attachShadow`.**

A `ShadowRoot` exposes its own options as properties (`mode`, `delegatesFocus`, `clonable`, `serializable`), so templ-maker can read them from the seed directly. That doesn't depend on how the seed got its shadow root, or on imp-h.

```js
const shadowRootInitSym = Symbol.for('templ-maker:shadowRootInit');

// onAssigned, in the `if (shadowRoot)` branch
/** @type {ShadowRootInit} */
const init = { mode: 'open' };
if (shadowRoot.delegatesFocus) init.delegatesFocus = true;
if (shadowRoot.clonable) init.clonable = true;
if (shadowRoot.serializable) init.serializable = true;
/** @type {any} */ (ctr)[shadowRootInitSym] = init;

// append()
if (!shadowRoot) {
    shadowRoot = host.attachShadow(ctr[shadowRootInitSym] ?? { mode: 'open' });
}
```

- **`mode` stays `open`.** templ-maker finds the seed's root through `parent.shadowRoot`, which is `null` for a closed root. So a closed seed is already treated as light DOM. Closed roots would need their own chat.
- **An instance that already has a shadow root** (its own declarative one, from a server) keeps it as is, as today.
- **Only the options that are set** go into `init`. An older browser without `clonable` or `serializable` reads `undefined`, so those are left out.

### Also from the template's attributes, as a fallback

The seed's shadow root is the best source. But for templates that arrive without a live shadow root (a future `pipe-in` path, say), templ-maker could also look at the template it's given. If it has `shadowrootdelegatesfocus`, `shadowrootclonable` or `shadowrootserializable` attributes, use those. imp-h's companion chat proposes copying them onto the template it hands over.

I'd put the seed's root first, and the template's attributes second, only when there is no seed root.

### README

One paragraph: the shadow root options of the seed (from `shadowrootdelegatesfocus` etc. on its `<template>`, or from `attachShadow`) are applied to every instance.

### Suggested tests

In templ-maker's `tests/`:

- A seed with `<template shadowrootmode=open shadowrootdelegatesfocus>`:
  - a second instance has `shadowRoot.delegatesFocus === true`;
  - `instance.focus()` focuses its first focusable element.
- A seed without options: other instances have `delegatesFocus === false`, as today.
- `shadowrootclonable` on the seed: `instance.cloneNode(true)` has a shadow root.
- An instance with its own declarative shadow root: its options are left alone.
- A light-DOM seed: unchanged.

### Then, in tree-mui

With this change, a page whose seed is server-rendered declarative shadow DOM gets `delegatesFocus` on every `tm-text-field`. With the imp-h change too, so does the imp-h path the demos use. tree-mui then only needs `shadowrootdelegatesfocus` on the `<template>` in `text-field/root.html`. The imp-h chat lists what to test there.

### Questions

1. Read the options from the seed's shadow root, as proposed?
2. The template's attributes as a fallback, or leave that until a path needs it?

## Update from the imp-h chat

**Status:** imp-h 0.1.0 is built in `importing/imp-h` (not yet committed or published). Nothing in templ-maker has been changed.

The imp-h chat ([ShadowRootOptions.md](../../../../importing/imp-h/Chats/ShadowRootOptions.md)) settled on this, which changes some of the proposal above:

- If the imported file has a `<template shadowrootmode>`, imp-h puts the first one's content into a shadow root created with that template's options. `closed` is supported.
- If not, the content between the markers goes into the host's **light DOM**.
- The template imp-h hands over (`Symbol.for('imp-h:template')`) carries the `shadowroot…` attributes.
- When there is a shadow root, imp-h also hands it to the `precede` script as `Symbol.for('imp-h:shadowRoot')`. That is the only way to reach a closed one.

### What templ-maker needs

1. **Light DOM: nothing.** A seed without a shadow root already gives `'light'`, and `append()` appends to the host.
2. **Options: as proposed above.** Read them from the seed's shadow root. imp-h now copies the attributes onto the template, so the fallback is available too.
3. **Closed: a small change in `onAssigned`.** Today, `parent.shadowRoot` is `null` for a closed root, so the seed would be treated as light DOM and every instance would get its content in light DOM, without any error. Instead:

    ```js
    const shadowRoot = parent.shadowRoot ?? scriptEl[Symbol.for('imp-h:shadowRoot')] ?? null;
    // …
    parent.clone = shadowRoot || parent;
    ```

    Then record `mode: shadowRoot.mode` in `init` too. In `append()`, use the root that `attachShadow` returns, as it already does, so closed works there with no other change.

### Questions

1. **`host.clone` exposes the root.** `append()` sets `host.clone = shadowRoot`, a public property. For a closed root that makes it reachable by any code, which undoes `closed`. Accept that (the property is the component's own API), or keep the closed root private (a symbol, or a `WeakMap` inside templ-maker)?
2. Support closed as above, or, as you suggested in the imp-h chat, warn in templ-maker and fall back to `open`? Supporting it looks small, apart from question 1.

## Bruce's Response I

> 1. Read the options from the seed's shadow root, as proposed?

Yes

> 2. The template's attributes as a fallback,

Let's go for it.

> 1. **`host.clone` exposes the root.** `append()` sets `host.clone = shadowRoot`, a public property. For a closed root that makes it reachable by any code, which undoes `closed`. Accept that (the property is the component's own API), or keep the closed root private (a symbol, or a `WeakMap` inside templ-maker)?

I suppose it should be private.  I don't think much will work with that as private, but that can be addressed later.

>  2. Support closed as above, or, as you suggested in the imp-h chat, warn in templ-maker and fall back to `open`? Supporting it looks small, apart from question 1.

Yes, but please add a console.warn being quite explicit that this mode isn't fully vetted out. 
 
## Claude's Response I

**Status:** built in templ-maker (not yet committed or published). 21 Playwright tests pass in Chromium, Firefox and WebKit.

### What changed

[TemplateMaker.js](../TemplateMaker.js):

- **`onAssigned`** finds the seed's root as `parent.shadowRoot ?? scriptEl[Symbol.for('imp-h:shadowRoot')]`, so a closed root from imp-h is found too.
- It reads the options from that root (`mode`, `delegatesFocus`, `clonable`, `serializable`). If there is no root, it reads them from the `shadowroot…` attributes of the template handed over (imp-h or pipe-in). They are stored on the constructor as `Symbol.for('templ-maker:shadowRootInit')` (also exported as `shadowRootInitSym`).
- The source is `'shadow'` when either of those gives options. So a template with `shadowrootmode` and no seed root now gives shadow roots, not light DOM.
- **`append()`** calls `attachShadow` with those options. An instance with its own shadow root keeps it, as before.
- **Closed:**
  - `onAssigned` logs a `console.warn` saying that closed mode is experimental and not fully vetted, and that `host.clone` is `null` after `append()`.
  - The root is never put on a public property. `host.clone` (and the seed's `clone`) is `null`, not the root.
  - Adopted stylesheets still go onto the closed root, since `append()` uses the root that `attachShadow` returns.

  I didn't add a `WeakMap` of closed roots: nothing in templ-maker needs to reach them after `append()`. It can be added when something does.

Also:

- **README:** a "Shadow root options" section, with a note on closed roots.
- **Tests:** [tests/shadow-root-options.spec.ts](../tests/shadow-root-options.spec.ts) and [tests/fixtures/shadow-root-options.html](../tests/fixtures/shadow-root-options.html). There was no Playwright setup, so I added `playwright.config.ts` (copied from imp-h) and put `test-results/` in `.gitignore`. The tests cover:
  - `delegatesFocus` from the seed, and `host.focus()` on another instance;
  - a seed without options;
  - `clonable` and `serializable`;
  - an instance with its own declarative root;
  - a light-DOM seed;
  - a closed seed (private root, `delegatesFocus`, the warning);
  - options from the template's attributes, with no seed root.

  Run against the old `TemplateMaker.js`, the four tests of new behavior fail and the other three pass.

### One thing to know

An instance with its own **closed** declarative shadow root isn't visible through `host.shadowRoot`. So `append()` calls `attachShadow`. If the modes match, the browser returns that declarative root with its children removed, and the server-rendered content is replaced by the template's. If they don't match, `attachShadow` throws. Neither case is tested. They seem acceptable for now, given the warning.

### Not done

- `types/templ-maker/types.d.ts` (a submodule) is unchanged. Nothing new is needed in the types.
- No version bump or publish. tree-mui needs a published templ-maker (and imp-h 0.1.x) before `tm-text-field` can rely on this.
