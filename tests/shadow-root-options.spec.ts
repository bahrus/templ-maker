import { test, expect, Page } from '@playwright/test';

async function load(page: Page) {
    await page.goto('/tests/fixtures/shadow-root-options.html');
    await page.waitForFunction(() => document.body.dataset.ready !== undefined);
}

test('shadowrootdelegatesfocus on the seed is applied to other instances', async ({ page }) => {
    await load(page);
    const result = await page.evaluate(() => {
        const host = document.getElementById('focus')!;
        host.focus();
        return {
            delegatesFocus: host.shadowRoot!.delegatesFocus,
            active: host.shadowRoot!.activeElement?.id,
        };
    });
    expect(result).toEqual({ delegatesFocus: true, active: 'inner' });
});

test('a seed without options gives instances without options', async ({ page }) => {
    await load(page);
    const delegatesFocus = await page.evaluate(() => document.getElementById('plain')!.shadowRoot!.delegatesFocus);
    expect(delegatesFocus).toBe(false);
});

test('shadowrootclonable and shadowrootserializable on the seed', async ({ page, browserName }) => {
    await load(page);
    const result = await page.evaluate(() => {
        const host = document.getElementById('clonable')!;
        const root = host.shadowRoot as any;
        if (!('clonable' in root)) return null; // browser without clonable
        return {
            clonable: root.clonable,
            serializable: root.serializable,
            copyHasRoot: !!(host.cloneNode(true) as Element).shadowRoot,
        };
    });
    test.skip(result === null, `${browserName} doesn't support clonable`);
    expect(result).toEqual({ clonable: true, serializable: true, copyHasRoot: true });
});

test('an instance with its own declarative shadow root keeps its options', async ({ page }) => {
    await load(page);
    const result = await page.evaluate(() => {
        const root = document.getElementById('own-root')!.shadowRoot!;
        return { delegatesFocus: root.delegatesFocus, own: !!root.getElementById('own') };
    });
    expect(result).toEqual({ delegatesFocus: false, own: true });
});

test('a light DOM seed is unchanged', async ({ page }) => {
    await load(page);
    const result = await page.evaluate(() => {
        const host = document.getElementById('light')! as any;
        return { shadowRoot: host.shadowRoot, text: host.textContent.trim(), cloneIsHost: host.clone === host };
    });
    expect(result).toEqual({ shadowRoot: null, text: 'light', cloneIsHost: true });
});

test('closed seed root: instances get a closed root that stays private, with a warning', async ({ page }) => {
    await load(page);
    const result = await page.evaluate(() => {
        const host = document.getElementById('closed')! as any;
        const root = (window as any).roots.get(host) as ShadowRoot;
        host.focus();
        return {
            publicRoot: host.shadowRoot,
            clone: host.clone,
            seedClone: (document.getElementById('seed-closed') as any).clone,
            mode: root.mode,
            delegatesFocus: root.delegatesFocus,
            active: root.activeElement?.id,
            warned: (window as any).warnings.some((w: string) => w.includes('closed shadow root') && w.includes('not fully vetted')),
        };
    });
    expect(result).toEqual({
        publicRoot: null, clone: null, seedClone: null,
        mode: 'closed', delegatesFocus: true, active: 'inner', warned: true,
    });
});

test('without a seed root, options come from the template attributes', async ({ page }) => {
    await load(page);
    const result = await page.evaluate(() => {
        const host = document.getElementById('fallback')!;
        host.focus();
        return {
            delegatesFocus: host.shadowRoot?.delegatesFocus,
            active: host.shadowRoot?.activeElement?.id,
        };
    });
    expect(result).toEqual({ delegatesFocus: true, active: 'inner' });
});
