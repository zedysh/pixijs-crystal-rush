# Decision records

Short notes on the choices that shape the code: what was decided, what else was considered, and what it costs. Format: [MADR](https://adr.github.io/madr/), trimmed.

| # | Decision |
| --- | --- |
| [1](0001-server-authoritative-engine.md) | A server-authoritative engine, shared by a Node server and a Web Worker |
| [2](0002-imperative-pixi-react-chrome.md) | An imperative PixiJS scene, with React for the HTML chrome only |
| [3](0003-redux-holds-settled-facts.md) | Redux holds settled facts; the scene holds animation |
| [4](0004-money-as-whole-cents.md) | Money as whole cents |
| [5](0005-message-queue-for-sequencing.md) | A promise queue and `await` for round sequencing |
| [6](0006-round-pace-set-by-the-server.md) | The pace of play is set by the server clock |
| [7](0007-two-repos-shared-modules.md) | Two repositories with a declared list of shared modules, for now |
| [8](0008-strict-lint-and-types.md) | Strict, type-aware lint; one TypeScript flag deferred |
