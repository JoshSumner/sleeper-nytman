# Architecture explorer maintenance

Open `architecture-explorer.html` directly in a modern browser. It is a standalone, offline product guide; no server or credentials required. Source links need internet access. The Pages packager is unchanged and does not publish this file; hosting requires a separate approved change.

## Source of truth

`catalog.json` records the owner-supplied main archive at the recorded commit, original file paths, descriptions, SHA-256 hashes, extracted symbols and references. `journeys.json` holds curated conceptual diagrams. `explorer.template.html` contains the UI. Do not edit the generated HTML directly. References are static evidence, not a complete call graph. In particular, a source mention or YAML reference is not proof of execution. The archive is not proof of deployed behavior. The seven new explorer files are excluded from the original application inventory (they are documented here).

## Update after application changes

1. Verify the new branch and commit; compare the tracked file inventory (including hidden files) to the catalog. Review changed files and update affected purposes, importance, execution/status, symbols, relationships, and journeys. Remove deleted entries and update links. Update the recorded baseline only to a real verified commit. If reviewing a working copy before commit, record that distinction in the status notes; do not invent a commit.
2. Recompute SHA-256 and sizes only after reviewing changed source. Check source-line references again; an unchanged filename does not mean unchanged behavior. The inventory test checks local files, so use a clean checkout without unrelated files.
3. From the root run `python3 build_architecture_explorer.py` and `python3 docs/architecture/check_architecture.py`. Commit the catalog, template/journeys if changed, generated HTML and relevant journal updates together. The checks detect changed bytes, missing/new files, invalid reference endpoints, out-of-range line numbers and stale generated HTML. They do not prove semantic correctness.
4. Open the generated page and exercise all tabs, filename search, layer filter, nested component details, relationship links and journeys at desktop and mobile widths.

## Package file responsibilities

- `architecture-explorer.html`: generated shareable offline application.
- `docs/architecture/catalog.json`: application component inventory and source-reference matrix.
- `docs/architecture/journeys.json`: twelve conceptual architecture/feature drill-downs.
- `docs/architecture/explorer.template.html`: editable HTML, CSS and JavaScript presentation.
- `docs/architecture/README.md`: this maintenance guide.
- `build_architecture_explorer.py`: deterministic standalone HTML builder.
- `docs/architecture/check_architecture.py`: documentation consistency checks.

No application code, runtime data or workflow settings are changed. Full runtime mapping, exact per-file data contracts, independently verified current deployment, and standalone PDF/SVG/Mermaid exports are outside this first version.
