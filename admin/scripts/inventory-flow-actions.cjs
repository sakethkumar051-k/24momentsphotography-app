// Source inventory, deliberately separate from proof that an action was executed.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const ts = require('typescript');
const root = path.resolve(__dirname, '../..');
const files = execFileSync('rg', ['--files', 'admin/app', 'admin/components', 'mobile/app', 'mobile/components'], { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(file => file.endsWith('.tsx')).sort();
const routes = files.filter(file => file.startsWith('admin/app/') ? file.endsWith('/page.tsx') : file.startsWith('mobile/app/') && !file.endsWith('_layout.tsx'));
const actions = [];
for (const file of files) {
  const source = fs.readFileSync(path.join(root, file), 'utf8');
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  function visit(node) {
    if (ts.isJsxAttribute(node) && ['onClick', 'onPress', 'onSubmit', 'href'].includes(node.name.getText(tree))) {
      const opening = node.parent.parent;
      const attributes = opening.attributes?.properties || [];
      const named = attributes.find(attr => ts.isJsxAttribute(attr) && ['aria-label', 'accessibilityLabel', 'title'].includes(attr.name.getText(tree)));
      actions.push({ file, line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
        element: opening.tagName?.getText(tree), trigger: node.name.getText(tree),
        label: named?.initializer?.getText(tree).slice(0, 160) || '',
        handler: node.initializer?.getText(tree).replace(/\s+/g, ' ').slice(0, 160) || '',
        evidence: 'source inventory; execution coverage is recorded separately in the audit report',
      });
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
}
const destination = path.join(root, 'docs/qa/2026-10-31-flow-inventory.json');
fs.writeFileSync(destination, JSON.stringify({ generated: '2026-10-31', sourceFiles: files.length, routeCount: routes.length, sourceActionCount: actions.length, routes, actions }, null, 2) + '\n');
console.log(JSON.stringify({ sourceFiles: files.length, routes: routes.length, sourceActions: actions.length, artifact: destination }));
