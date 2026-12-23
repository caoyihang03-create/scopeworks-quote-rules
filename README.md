# ScopeWorks Quote Rules

A small, dependency-free configurable product pricing engine for Node.js. Complex quotation work is less about rendering a price and more about preventing impossible configurations, handling discrete quantity breaks exactly, and explaining every calculation. This reference engine makes those rules auditable.

## Quick start

Requires Node.js 20+.

    npm test
    npm run demo

CLI: `node cli.mjs examples/catalog.json examples/request.json`. The included fictional modular product catalog produces a USD 925.00 quote for five kits (92,500 minor units). It does not represent any real supplier pricing. For custom inputs, replace both JSON paths.

## API

    import { compileCatalog, quote } from './src/engine.mjs';
    const catalog = compileCatalog(rawCatalog);
    const result = quote(catalog, { quantity: 5, options: { mount: 2, sensor: 1 } });

Catalog: version, currency (three uppercase letters), base (unitMinor, optional tiers), options keyed by lowercase stable ID. Each option accepts unitMinor, maxQty (default one per base product), requires and excludes arrays, and optional tiers of { minQty, unitMinor }. Tier thresholds must increase and start at 2. All amounts are safe integer minor units.

Request: quantity is positive integer base-product units; options values are positive integer counts **per** base product. Omit deselected options. The engine applies the largest satisfied all-units tier based on total units of each item; tiers do not price incremental blocks. It checks requirements rather than silently adding items. An incompatibility on either selected option is effective.

Successful results include catalog version, currency, ordered lines with quantity, unit rate, applicable tier threshold and total, plus grand total. Rejected requests return a structured errors array without a payable price. CLI exits 0 on success, 1 for rejected request, 2 for malformed file or catalog.

## Architecture and guarantees

- Compile-time validation: reference integrity, duplicate rules, dependency cycles, contradictory transitive requirement closures, tier order and integer price constraints.
- Runtime validation: unknown options, positive quantities and limits, missing prerequisites, symmetric incompatibility detection.
- BigInt calculations ensure exact arithmetic internally; any public integer overflow rejects the transaction. Inputs and outputs are conventionally numeric JSON.
- Sorting by stable ID gives reproducible output independent of object insertion order; compiled catalog is frozen.
- No I/O beyond explicit CLI file inputs. No external dependencies or API calls.
- Regression fixtures cover the quote, tiers, contradictory graphs and boundary cases.

## Limits

This is a rule/pricing library, not a production CPQ or invoicing system. It does not optimize options, infer taxes, handle FX or shipping, support bundles, discounts, fractional units, tier stacking, persistence, signatures or concurrent catalog changes. A valid currency-shaped string does not establish that a real currency has two decimal places. The integrator must choose the unit scale and bind quotes to a commercial catalog version. Production deployment should validate input size, access permissions, quote expiry, catalog authenticity and applicable tax rules. No customer data or existing product code is included.

## License

MIT. See LICENSE.

