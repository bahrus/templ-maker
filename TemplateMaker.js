// @ts-check
/** @import {TemplateMakerProps, AllProps, FeatureSpawnContext, TemplateSource} from './types/templ-maker/types' */

/**
 * Symbol key used to store the template on the custom element constructor.
 */
const templateSym = Symbol.for('templ-maker:template');

/**
 * Symbol key used to store the template source type on the constructor.
 */
const templateSourceSym = Symbol.for('templ-maker:templateSource');

/**
 * Symbol key used to store adopted CSSStyleSheets on the constructor.
 */
const adoptedSheetsSym = Symbol.for('templ-maker:adoptedStylesheets');

const rendered = Symbol.for('templ-maker:rendered');

/**
 * Symbol key used to store the seed's shadow root options (a ShadowRootInit)
 * on the constructor, so every instance gets a shadow root like the seed's.
 */
const shadowRootInitSym = Symbol.for('templ-maker:shadowRootInit');

/**
 * Reads the options of an existing shadow root.
 * Only the options that are set are included, so browsers without
 * clonable / serializable leave them out.
 * @param {ShadowRoot} root
 * @returns {ShadowRootInit}
 */
function initFromRoot(root) {
    /** @type {ShadowRootInit} */
    const init = { mode: root.mode };
    if (root.delegatesFocus) init.delegatesFocus = true;
    if (/** @type {any} */ (root).clonable) /** @type {any} */ (init).clonable = true;
    if (/** @type {any} */ (root).serializable) /** @type {any} */ (init).serializable = true;
    return init;
}

/**
 * Reads shadow root options from the shadowroot… attributes of a template
 * (imp-h copies them onto the template it hands over).
 * Returns null if the template has no shadowrootmode attribute.
 * @param {HTMLTemplateElement} templ
 * @returns {ShadowRootInit | null}
 */
function initFromTemplate(templ) {
    const mode = templ.getAttribute('shadowrootmode');
    if (mode === null) return null;
    /** @type {ShadowRootInit} */
    const init = { mode: mode === 'closed' ? 'closed' : 'open' };
    if (templ.hasAttribute('shadowrootdelegatesfocus')) init.delegatesFocus = true;
    if (templ.hasAttribute('shadowrootclonable')) /** @type {any} */ (init).clonable = true;
    if (templ.hasAttribute('shadowrootserializable')) /** @type {any} */ (init).serializable = true;
    return init;
}

/**
 * TemplateMaker is a custom element feature that captures the initial DOM
 * fragment from a "seed" element (the first instance defined via a cede script),
 * stores it as a template on the constructor, and provides cloning/appending
 * capabilities to all subsequent instances.
 *
 * @implements {TemplateMakerProps}
 */
class TemplateMaker {
    /** @type {WeakRef<Element> | undefined} */
    #hostRef;

    /** @type {DocumentFragment | null} */
    #clone = null;

    /**
     * @param {Element} hostElement
     * @param {FeatureSpawnContext} ctx
     * @param {Partial<TemplateMakerProps>} [initVals]
     */
    constructor(hostElement, ctx, initVals) {
        if ((/** @type {any} */ (hostElement))[rendered]) return;
        this.#hostRef = new WeakRef(hostElement);
        const ctr = /** @type {any} */ (hostElement.constructor);
        const template = /** @type {HTMLTemplateElement | undefined} */ (ctr[templateSym]);
        if (template) {
            this.#clone = /** @type {DocumentFragment} */ (template.content.cloneNode(true));
            /** @type {any} */ (hostElement).clone = this.#clone;
        }
        if (initVals) {
            Object.assign(this, initVals);
        }
    }

    connectedCallback() {
        this.append();
    }

    /**
     * The cloned DocumentFragment from the stored template.
     */
    get clone() {
        return this.#clone;
    }

    /**
     * Appends the clone to the host element's shadow root (if the template
     * originated from a shadow root) or to the element itself (light DOM).
     *
     * After appending, replaces host.clone with the ShadowRoot or the host
     * element itself so the consumer can continue "updating the clone" conceptually.
     *
     * A new shadow root is created with the seed's options (mode, delegatesFocus,
     * clonable, serializable). If the root is closed, host.clone is set to null
     * rather than exposing the root.
     */
    append() {
        const host = this.#hostRef?.deref();
        if (!host || !this.#clone) return;
        const ctr = /** @type {any} */ (host.constructor);
        const source = /** @type {TemplateSource | undefined} */ (ctr[templateSourceSym]);
        if (source === 'shadow') {
            const init = /** @type {ShadowRootInit | undefined} */ (ctr[shadowRootInitSym]) ?? { mode: 'open' };
            // An instance with its own (open) declarative shadow root keeps it as is.
            // attachShadow returns the root even when it is closed.
            const shadowRoot = host.shadowRoot ?? host.attachShadow(init);
            shadowRoot.appendChild(this.#clone);
            // Apply adopted stylesheets if any were extracted during onAssigned
            const sheets = /** @type {CSSStyleSheet[] | undefined} */ (ctr[adoptedSheetsSym]);
            if (sheets) {
                shadowRoot.adoptedStyleSheets = [...shadowRoot.adoptedStyleSheets, ...sheets];
            }
            // Don't expose a closed root through a public property
            /** @type {any} */ (host).clone = shadowRoot.mode === 'closed' ? null : shadowRoot;
        } else {
            host.appendChild(this.#clone);
            /** @type {any} */ (host).clone = host;
        }
        this.#clone = null;
    }

    /**
     * Called once by assignFeatures after the getter is installed on the prototype.
     * Captures the seed element's DOM fragment and stores it as a template on the constructor.
     *
     * @param {Function} ctr - The custom element constructor
     * @param {import('./types/assign-gingerly/types').FeatureConfig} featureConfig
     * @param {string} key - The feature key
     */
    static onAssigned(ctr, featureConfig, key) {
        const seedRef = /** @type {WeakRef<HTMLScriptElement> | undefined} */ (
            /** @type {any} */ (ctr).seedRef
        );
        if (!seedRef) return;
        const scriptEl = seedRef.deref();
        if (!scriptEl) return;

        const parent = scriptEl.parentElement;
        if (!parent) return;

        let template = (/** @type{any} **/(scriptEl))[Symbol.for('imp-h:template')] || (/** @type{any} **/(scriptEl))[Symbol.for('pipe-in:template')];
        
        
        // Check for shadow root first. A closed root isn't reachable through
        // parent.shadowRoot, so imp-h hands it over on the script element.
        /** @type {ShadowRoot | null} */
        const shadowRoot = parent.shadowRoot
            ?? (/** @type {any} */ (scriptEl))[Symbol.for('imp-h:shadowRoot')]
            ?? null;

        // Shadow root options: from the seed's root if there is one,
        // otherwise from the shadowroot… attributes of the template handed over.
        const init = shadowRoot
            ? initFromRoot(shadowRoot)
            : (template ? initFromTemplate(template) : null);

        /** @type {TemplateSource} */
        const source = init ? 'shadow': 'light'
        if (init?.mode === 'closed') {
            console.warn(
                `templ-maker: <${parent.localName}> uses a closed shadow root. ` +
                `Closed mode is experimental and not fully vetted: templ-maker keeps the root private, ` +
                `so host.clone is null after append(), and code that relies on host.clone or host.shadowRoot won't work.`,
                parent
            );
        }
        if(!template){
            template = document.createElement('template');
            if (shadowRoot) {
                // Clone shadow root contents into the template
                for (const node of Array.from(shadowRoot.childNodes)) {
                    template.content.appendChild(node.cloneNode(true));
                }

            } else {
                // Clone children excluding the seed script element
                for (const node of Array.from(parent.childNodes)) {
                    if (node === scriptEl) continue;
                    template.content.appendChild(node.cloneNode(true));
                }
            }
        }

        if(init){
            // Extract <style adopt> elements into adopted stylesheets
            const styleEls = template.content.querySelectorAll('style[adopt]');
            if (styleEls.length > 0) {
                const sheets = [];
                for (const styleEl of styleEls) {
                    const sheet = new CSSStyleSheet();
                    sheet.replaceSync(styleEl.textContent);
                    sheets.push(sheet);
                    styleEl.remove();
                }
                /** @type {any} */ (ctr)[adoptedSheetsSym] = sheets;
            }
        }
        
        // Don't expose a closed root through a public property
        /** @type {any} */ (parent).clone = shadowRoot
            ? (shadowRoot.mode === 'closed' ? null : shadowRoot)
            : parent;



        (/** @type {any} */ (parent))[rendered] = true;

        /** @type {any} */ (ctr)[templateSym] = template;
        /** @type {any} */ (ctr)[templateSourceSym] = source;
        if (init) /** @type {any} */ (ctr)[shadowRootInitSym] = init;
    }
}

export { TemplateMaker, templateSym, templateSourceSym, adoptedSheetsSym, shadowRootInitSym };
