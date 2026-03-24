# axe-core Injection & Execution via playwright-cli

## Inject axe-core into the app frame

First discover which frame contains the app content (see SKILL.md), then inject:

```bash
playwright-cli run-code "async page => {
  var appFrame = page.frames().find(function(f) {
    return f.url().indexOf('<app-path>') !== -1;
  });
  var target = appFrame || page.mainFrame();

  await target.evaluate(async function() {
    if (typeof window.axe === 'undefined') {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js';
      document.head.appendChild(s);
      await new Promise(function(resolve) { s.onload = resolve; });
    }
  });

  return 'axe-core injected: ' + await target.evaluate(function() { return typeof window.axe; });
}"
```

Replace `<app-path>` with the unique URL segment of the app (e.g. `webchart`, `swap-calculator`).

If the app uses multiple iframes, inject axe-core into EACH frame that contains interactive content.

## Run WCAG 2.1 AA scan

```bash
playwright-cli run-code "async page => {
  var appFrame = page.frames().find(function(f) {
    return f.url().indexOf('<app-path>') !== -1;
  });
  var target = appFrame || page.mainFrame();

  var results = await target.evaluate(async function() {
    var opts = {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']
      }
    };
    var r = await window.axe.run(document, opts);
    return {
      violations: r.violations.map(function(v) {
        return {
          id: v.id,
          impact: v.impact,
          description: v.description,
          helpUrl: v.helpUrl,
          wcagTags: v.tags.filter(function(t) { return t.indexOf('wcag') === 0; }),
          nodes: v.nodes.length,
          targets: v.nodes.slice(0, 5).map(function(n) { return n.target.join(' > '); })
        };
      }),
      passes: r.passes.length,
      incomplete: r.incomplete.length
    };
  });

  return results;
}"
```

## Run on a specific scope

To scan only a portion of the page (e.g. a dialog that just opened):

```bash
playwright-cli run-code "async page => {
  var appFrame = page.frames().find(function(f) {
    return f.url().indexOf('<app-path>') !== -1;
  });
  var target = appFrame || page.mainFrame();

  var results = await target.evaluate(async function() {
    var scope = document.querySelector('[role=\"dialog\"]');
    if (!scope) return { error: 'no dialog found' };
    var r = await window.axe.run(scope, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    });
    return {
      violations: r.violations.map(function(v) {
        return { id: v.id, impact: v.impact, description: v.description, nodes: v.nodes.length };
      })
    };
  });

  return results;
}"
```

## Scan across iframes

axe-core runs within a single frame context. For multi-iframe apps, run separately in each frame:

```bash
playwright-cli run-code "async page => {
  var results = [];
  for (var i = 0; i < page.frames().length; i++) {
    var frame = page.frames()[i];
    try {
      var hasContent = await frame.evaluate(function() {
        return document.querySelectorAll('button, input, a, [role]').length;
      });
      if (hasContent < 1) continue;

      // inject axe-core
      await frame.evaluate(async function() {
        if (typeof window.axe === 'undefined') {
          var s = document.createElement('script');
          s.src = 'https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js';
          document.head.appendChild(s);
          await new Promise(function(resolve) { s.onload = resolve; });
        }
      });

      var r = await frame.evaluate(async function() {
        var res = await window.axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] }
        });
        return { violations: res.violations.length, passes: res.passes.length };
      });

      results.push({ frame: frame.name() || frame.url().substring(0, 60), violations: r.violations, passes: r.passes });
    } catch(e) {
      results.push({ frame: frame.name() || '(unknown)', error: e.message });
    }
  }
  return results;
}"
```

## Important Notes

- **Always use `function()` keyword.** Arrow functions break in playwright-cli run-code.
- **axe-core CDN may be blocked by CSP.** If injection fails, download axe.min.js locally and inject via file content instead.
- **axe-core has zero false positives policy.** Trust its violations — they are real. But it under-reports, so don't assume "no violations" means accessible.
- **`incomplete` results** mean axe-core found something suspicious but needs human judgment. Review these — they often contain real issues.
- **Run axe-core AFTER the page is fully loaded.** Wait for spinners or loading indicators to disappear before scanning.
