# Changelog

## [4.15.0](https://github.com/chrischall/gogcli-mcp/compare/v4.14.2...v4.15.0) (2026-12-31)


### Features

* add gog 0.51 and 0.52 features to Sheets, Docs, Gmail, Chat, Drive and Calendar ([#513](https://github.com/chrischall/gogcli-mcp/issues/513)) ([a0f86a2](https://github.com/chrischall/gogcli-mcp/commit/a0f86a2fbbdedcb98033d6895ef87bcedbcff465))
* require gog 0.52.0 and keep partial calendar results ([#511](https://github.com/chrischall/gogcli-mcp/issues/511)) ([c2d1f11](https://github.com/chrischall/gogcli-mcp/commit/c2d1f11bc9819339acc381fd7f820c6fd25de959))


### Bug Fixes

* stop results from a partly failed gog call triggering sign-in or retry hints ([#515](https://github.com/chrischall/gogcli-mcp/issues/515)) ([003c330](https://github.com/chrischall/gogcli-mcp/commit/003c330b5fec53f3f2c93c0f6b530a55c381bec6))

## [4.14.2](https://github.com/chrischall/gogcli-mcp/compare/v4.14.1...v4.14.2) (2026-12-23)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils to 3.17.1 ([#505](https://github.com/chrischall/gogcli-mcp/issues/505)) ([91764c0](https://github.com/chrischall/gogcli-mcp/commit/91764c0f1700ae74f5726a3bb64d407d999a9e5f))
* **deps:** bump the MCP SDK to 2.6.0 ([#507](https://github.com/chrischall/gogcli-mcp/issues/507)) ([78a6946](https://github.com/chrischall/gogcli-mcp/commit/78a6946681f70dd5a1c90c66020fb54f5c7569c5))

## [4.14.1](https://github.com/chrischall/gogcli-mcp/compare/v4.14.0...v4.14.1) (2026-12-22)


### Documentation

* list the 19 packages now hosted on mcp-host ([#503](https://github.com/chrischall/gogcli-mcp/issues/503)) ([8a72047](https://github.com/chrischall/gogcli-mcp/commit/8a720474ddd86de53c18771e1351d6755777eb8a))

## [4.14.0](https://github.com/chrischall/gogcli-mcp/compare/v4.13.1...v4.14.0) (2026-12-22)


### Features

* require gog 0.50.0 and expose its new Gmail, Calendar, Docs, Contacts, Chat and Drive features ([#500](https://github.com/chrischall/gogcli-mcp/issues/500)) ([05d516f](https://github.com/chrischall/gogcli-mcp/commit/05d516f53aa265de33b8b1b2bc9032a196216d1d))


### Bug Fixes

* shorten 12 package descriptions so the MCP Registry accepts them ([#502](https://github.com/chrischall/gogcli-mcp/issues/502)) ([be3c506](https://github.com/chrischall/gogcli-mcp/commit/be3c506e92c081f3ace6e77b63d2bb025ee3bcc1))

## [4.13.1](https://github.com/chrischall/gogcli-mcp/compare/v4.13.0...v4.13.1) (2026-12-20)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils from 3.13.2 to 3.14.0 in the production-dependencies group ([#498](https://github.com/chrischall/gogcli-mcp/issues/498)) ([926d09c](https://github.com/chrischall/gogcli-mcp/commit/926d09c9c9df45079eb47db57f665a364881ad81))
* **deps:** bump the production-dependencies group with 2 updates ([#496](https://github.com/chrischall/gogcli-mcp/issues/496)) ([e597ba1](https://github.com/chrischall/gogcli-mcp/commit/e597ba1139eec28851f9147e939f04d00e8ac606))

## [4.13.0](https://github.com/chrischall/gogcli-mcp/compare/v4.12.0...v4.13.0) (2026-12-05)


### Features

* wrap every remaining gog command, with eleven new service packages ([#490](https://github.com/chrischall/gogcli-mcp/issues/490)) ([b21e8af](https://github.com/chrischall/gogcli-mcp/commit/b21e8afebc47dffb725565d1bfaa49baa4189e27))
* wrap the remaining gog commands, with new backup and config packages ([#493](https://github.com/chrischall/gogcli-mcp/issues/493)) ([7cfd9f7](https://github.com/chrischall/gogcli-mcp/commit/7cfd9f7cd390d7034aac31f24e8478e7ef06dd21))


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils from 3.6.0 to 3.8.1 in the production-dependencies group ([#481](https://github.com/chrischall/gogcli-mcp/issues/481)) ([510fc87](https://github.com/chrischall/gogcli-mcp/commit/510fc878269ae6b69fd1026891715d4e24f8b87c))
* **deps:** bump @chrischall/mcp-utils from 3.8.1 to 3.9.0 in the production-dependencies group ([#484](https://github.com/chrischall/gogcli-mcp/issues/484)) ([2a5ab9d](https://github.com/chrischall/gogcli-mcp/commit/2a5ab9d371746c041d9b6cc792253a1a2cb8106d))
* **deps:** bump cross-spawn from 7.0.6 to 7.1.2 in the security group across 1 directory ([#488](https://github.com/chrischall/gogcli-mcp/issues/488)) ([8710c50](https://github.com/chrischall/gogcli-mcp/commit/8710c50dd1b00c960ec54be06eedc5e52fab3448))
* **deps:** require gog 0.48.2 and pin hosted installs to it ([#489](https://github.com/chrischall/gogcli-mcp/issues/489)) ([01c51ae](https://github.com/chrischall/gogcli-mcp/commit/01c51aee91f9a6fdbe42d5f4eee61d2fb29f2724))


### Documentation

* **auth-scopes:** say gog_keep_run forwards a confined key path ([#492](https://github.com/chrischall/gogcli-mcp/issues/492)) ([53f4afa](https://github.com/chrischall/gogcli-mcp/commit/53f4afa1f8b6470d7b7ee5e9e793eef0d1874149))

## [4.12.0](https://github.com/chrischall/gogcli-mcp/compare/v4.11.1...v4.12.0) (2026-11-09)


### Features

* **gmail:** decoded draft reads, review copies, patch edits and a confirm allowlist ([#478](https://github.com/chrischall/gogcli-mcp/issues/478)) ([2cf4fd1](https://github.com/chrischall/gogcli-mcp/commit/2cf4fd129fe76cabf82a751028c38822e2dec7f9))

## [4.11.1](https://github.com/chrischall/gogcli-mcp/compare/v4.11.0...v4.11.1) (2026-11-08)


### Bug Fixes

* **maps:** pass GOG_PLACES_API_KEY to gog so hosted place lookups work ([#476](https://github.com/chrischall/gogcli-mcp/issues/476)) ([6ae5eb1](https://github.com/chrischall/gogcli-mcp/commit/6ae5eb1648ae3745f8c6379983258101fa2aae57))

## [4.11.0](https://github.com/chrischall/gogcli-mcp/compare/v4.10.0...v4.11.0) (2026-11-08)


### Features

* **maps:** turn an itinerary into pins, a Google Maps shortlist and a My Maps import ([#472](https://github.com/chrischall/gogcli-mcp/issues/472)) ([a548a4b](https://github.com/chrischall/gogcli-mcp/commit/a548a4b20cd7a6510256b37bddbf7356065de990))


### Bug Fixes

* require gog 0.48.0 so hosted connectors get its Gmail, Calendar and auth fixes ([#474](https://github.com/chrischall/gogcli-mcp/issues/474)) ([35cadd3](https://github.com/chrischall/gogcli-mcp/commit/35cadd34e48dd4a235345040b576c95c8da0e6c0))

## [4.10.0](https://github.com/chrischall/gogcli-mcp/compare/v4.9.1...v4.10.0) (2026-11-06)


### Features

* **uploads:** send files from hosted sessions via upload slots and blobKeys ([#470](https://github.com/chrischall/gogcli-mcp/issues/470)) ([5619644](https://github.com/chrischall/gogcli-mcp/commit/5619644a73a2564e961386814bf38084c8edd105))

## [4.9.1](https://github.com/chrischall/gogcli-mcp/compare/v4.9.0...v4.9.1) (2026-11-01)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils from 3.0.3 to 3.3.1 in the production-dependencies group ([#466](https://github.com/chrischall/gogcli-mcp/issues/466)) ([f8b3421](https://github.com/chrischall/gogcli-mcp/commit/f8b3421a85a796fa3785e52db037f40c0dbb359a))
* **deps:** bump the production-dependencies group across 1 directory with 2 updates ([#469](https://github.com/chrischall/gogcli-mcp/issues/469)) ([ff1678f](https://github.com/chrischall/gogcli-mcp/commit/ff1678f68cb3ceeb760b54864f7163042b9a818c))

## [4.9.0](https://github.com/chrischall/gogcli-mcp/compare/v4.8.1...v4.9.0) (2026-10-21)


### Features

* **gmail:** add HTML notes to forwards (requires gog 0.46.0) ([#463](https://github.com/chrischall/gogcli-mcp/issues/463)) ([7e4f78c](https://github.com/chrischall/gogcli-mcp/commit/7e4f78cef3926e58092b91d9ef34cdc14a386de4))


### Bug Fixes

* **gmail:** show the HTML note in the forward confirmation prompt ([#464](https://github.com/chrischall/gogcli-mcp/issues/464)) ([5bf08a6](https://github.com/chrischall/gogcli-mcp/commit/5bf08a6af336f6c6c1b8f6ec0e2f27cfb7681145))


### Documentation

* **mint:** add sample prompts for the public catalog ([#461](https://github.com/chrischall/gogcli-mcp/issues/461)) ([92ebb4b](https://github.com/chrischall/gogcli-mcp/commit/92ebb4b7f0f8631f3fbf32b789ffa4e518daa4dc))

## [4.8.1](https://github.com/chrischall/gogcli-mcp/compare/v4.8.0...v4.8.1) (2026-10-16)


### Bug Fixes

* **plugin:** launch the published package so marketplace installs start ([#456](https://github.com/chrischall/gogcli-mcp/issues/456)) ([a76c546](https://github.com/chrischall/gogcli-mcp/commit/a76c5464f330cf8749eb0c412bd8b6d5add80178))
* **security:** confine each comma-separated attach path and close gog_*_run roster, tracking and watch gaps ([#455](https://github.com/chrischall/gogcli-mcp/issues/455)) ([072d83a](https://github.com/chrischall/gogcli-mcp/commit/072d83aa8efaed80ea675ece2a250131d1ea845a))


### Documentation

* mcp-host re-pins gog when a registration follows a release ([#452](https://github.com/chrischall/gogcli-mcp/issues/452)) ([99c4d79](https://github.com/chrischall/gogcli-mcp/commit/99c4d79c34cabd44be17c44be14aa65bb28c1556))

## [4.8.0](https://github.com/chrischall/gogcli-mcp/compare/v4.7.1...v4.8.0) (2026-10-12)


### Features

* support gog 0.44 — Gmail signatures, Meet settings, search recipients ([#451](https://github.com/chrischall/gogcli-mcp/issues/451)) ([7ea93a9](https://github.com/chrischall/gogcli-mcp/commit/7ea93a9f26e4e1d4710c2a3b86d8d867bad52edb))


### Bug Fixes

* **deps:** bump @modelcontextprotocol/server from 2.3.0 to 2.3.1 in the production-dependencies group ([#450](https://github.com/chrischall/gogcli-mcp/issues/450)) ([c29decf](https://github.com/chrischall/gogcli-mcp/commit/c29decf1163a5c1e5306bb677fbf99b3062e1b8e))


### Documentation

* make AGENTS.md a symlink to CLAUDE.md ([#447](https://github.com/chrischall/gogcli-mcp/issues/447)) ([bb10810](https://github.com/chrischall/gogcli-mcp/commit/bb10810ca4d40b3db5eefde859962bc9471f4c6c))

## [4.7.1](https://github.com/chrischall/gogcli-mcp/compare/v4.7.0...v4.7.1) (2026-10-09)


### Bug Fixes

* annotate tools truthfully and sync manifests with the served tools ([#443](https://github.com/chrischall/gogcli-mcp/issues/443)) ([674a084](https://github.com/chrischall/gogcli-mcp/commit/674a084d1b11eefa93e369217b864edc8202c739))
* declare the plugin MCP config under the mcpServers key Claude Code reads ([#444](https://github.com/chrischall/gogcli-mcp/issues/444)) ([ba0cdf2](https://github.com/chrischall/gogcli-mcp/commit/ba0cdf248b22f66a38dbc3e3c7df7fdee48ea87e))
* **deps:** bump source-map-js from 1.2.1 to 1.2.2 in the security group across 1 directory ([#442](https://github.com/chrischall/gogcli-mcp/issues/442)) ([84d525f](https://github.com/chrischall/gogcli-mcp/commit/84d525fb49fe255b29a7544c827a53cc6c707b43))
* **deps:** update @chrischall/mcp-utils to 3.0.0 ([#441](https://github.com/chrischall/gogcli-mcp/issues/441)) ([062cf37](https://github.com/chrischall/gogcli-mcp/commit/062cf37ae307734d3a710a93b77bd3781d5b33cb))
* harden gog_auth_run and trim dead Gmail inputs ([#438](https://github.com/chrischall/gogcli-mcp/issues/438)) ([b43f45f](https://github.com/chrischall/gogcli-mcp/commit/b43f45f2742801fed6379065d741bc1191ff00a0))
* point plugin skills at the plugin root so Claude Code loads them ([#445](https://github.com/chrischall/gogcli-mcp/issues/445)) ([6cda1ca](https://github.com/chrischall/gogcli-mcp/commit/6cda1ca57bb91911390ec0f505ace897adf34202))


### Documentation

* remove the stale Sheets-only skill copy from the gogcli-mcp package ([#446](https://github.com/chrischall/gogcli-mcp/issues/446)) ([5e344ed](https://github.com/chrischall/gogcli-mcp/commit/5e344edc221689e9b1f34f58588a79c19ab5f244))

## [4.7.0](https://github.com/chrischall/gogcli-mcp/compare/v4.6.3...v4.7.0) (2026-10-07)


### Features

* **deps:** support MCP_CONFIRM_ELICITATION=off via mcp-utils 2.15.0 ([#435](https://github.com/chrischall/gogcli-mcp/issues/435)) ([10e22e4](https://github.com/chrischall/gogcli-mcp/commit/10e22e45a9a285ab1483452d203c1950f929e34f))


### Bug Fixes

* **gmail:** refuse a forwarding filter instead of hanging when MCP_CONFIRM_ELICITATION=off ([#437](https://github.com/chrischall/gogcli-mcp/issues/437)) ([3bb1b2a](https://github.com/chrischall/gogcli-mcp/commit/3bb1b2afd19c932e28fcd5c8e15a88f32248ca5e))


### Documentation

* document MCP_CONFIRM_ELICITATION ([#436](https://github.com/chrischall/gogcli-mcp/issues/436)) ([5812848](https://github.com/chrischall/gogcli-mcp/commit/58128482957476e9d1a2235bd099c4926f60c8d7))
* **hosting:** mcp-host now flags new tools on the allowlisted registrations ([#433](https://github.com/chrischall/gogcli-mcp/issues/433)) ([67694ca](https://github.com/chrischall/gogcli-mcp/commit/67694caa4e694dce05ddcd02b4da1bf522bc6811))

## [4.6.3](https://github.com/chrischall/gogcli-mcp/compare/v4.6.2...v4.6.3) (2026-10-05)


### Bug Fixes

* **auth:** stop warning of a 7-day expiry for a token that has already outlived it ([#431](https://github.com/chrischall/gogcli-mcp/issues/431)) ([fec6182](https://github.com/chrischall/gogcli-mcp/commit/fec61825c91a1fc3bdc4218f42906f927b40383b))

## [4.6.2](https://github.com/chrischall/gogcli-mcp/compare/v4.6.1...v4.6.2) (2026-10-05)


### Bug Fixes

* **deps:** bump @modelcontextprotocol/server from 2.1.0 to 2.2.0 in the production-dependencies group ([#428](https://github.com/chrischall/gogcli-mcp/issues/428)) ([53a3089](https://github.com/chrischall/gogcli-mcp/commit/53a3089b040253ab034304fb42f97618caaa0e11))
* **deps:** require @chrischall/mcp-utils 2.14.0 and MCP SDK 2.3.0 ([#430](https://github.com/chrischall/gogcli-mcp/issues/430)) ([60ffa91](https://github.com/chrischall/gogcli-mcp/commit/60ffa917c7a2d47c13706440a77d703076a7e3ee))

## [4.6.1](https://github.com/chrischall/gogcli-mcp/compare/v4.6.0...v4.6.1) (2026-10-03)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils to 2.13.0 ([#425](https://github.com/chrischall/gogcli-mcp/issues/425)) ([f12d498](https://github.com/chrischall/gogcli-mcp/commit/f12d498d61ecebedae798c1b65194b6361a0b20c))


### Documentation

* describe full-mode redaction as the shared redactor alone ([#423](https://github.com/chrischall/gogcli-mcp/issues/423)) ([f98ca2c](https://github.com/chrischall/gogcli-mcp/commit/f98ca2c5dfe93429a20b3b91b757ee63e028ca67))

## [4.6.0](https://github.com/chrischall/gogcli-mcp/compare/v4.5.2...v4.6.0) (2026-10-02)


### Features

* **gogcli:** expose 0.43 batch operations ([#418](https://github.com/chrischall/gogcli-mcp/issues/418)) ([f14e0f7](https://github.com/chrischall/gogcli-mcp/commit/f14e0f79ad814c3a7a9e4eed1303ccc25472acfb))

## [4.5.2](https://github.com/chrischall/gogcli-mcp/compare/v4.5.1...v4.5.2) (2026-09-27)


### Bug Fixes

* **deps:** bump @modelcontextprotocol/server from 2.0.0 to 2.1.0 in the production-dependencies group ([#415](https://github.com/chrischall/gogcli-mcp/issues/415)) ([6d74c4c](https://github.com/chrischall/gogcli-mcp/commit/6d74c4c6a4a5c0db9d3af10498f49c7cbf6e7575))
* **gmail:** bound inlineMaxBytes at 10 MiB so an attachment fails with its own message under mcp-host's 14 MiB result limit ([#417](https://github.com/chrischall/gogcli-mcp/issues/417)) ([729d6f4](https://github.com/chrischall/gogcli-mcp/commit/729d6f49517cc559865a91d82067fdbb1b79a702))

## [4.5.1](https://github.com/chrischall/gogcli-mcp/compare/v4.5.0...v4.5.1) (2026-09-25)


### Bug Fixes

* **dispatch:** confirm before tools that notify, grant access, run code or permanently delete ([#409](https://github.com/chrischall/gogcli-mcp/issues/409)) ([28ed871](https://github.com/chrischall/gogcli-mcp/commit/28ed871e392e53897dfb9466111f42f6fb484b92))
* **gates:** confirm raw API writes and close escape-hatch routes around confirmation ([#411](https://github.com/chrischall/gogcli-mcp/issues/411)) ([f49a15b](https://github.com/chrischall/gogcli-mcp/commit/f49a15b920f993bbaf736b744b58c2b0757600e3))

## [4.5.0](https://github.com/chrischall/gogcli-mcp/compare/v4.4.0...v4.5.0) (2026-09-24)


### Features

* use the fleet-wide MCP_CONFIRM_MODE settings and default to asking the user ([#406](https://github.com/chrischall/gogcli-mcp/issues/406)) ([e605d4f](https://github.com/chrischall/gogcli-mcp/commit/e605d4f8ecd0e40358072d916c56a6b3bfd9d203))


### Bug Fixes

* **deps:** use mcp-utils' shared confirm-token fallback ([#404](https://github.com/chrischall/gogcli-mcp/issues/404)) ([e9d3637](https://github.com/chrischall/gogcli-mcp/commit/e9d363778c40ab87c4e5f525626a14478231e51c))

## [4.4.0](https://github.com/chrischall/gogcli-mcp/compare/v4.3.0...v4.4.0) (2026-09-24)


### Features

* ask before Chat posts, Drive shares, Classroom announcements and invitations, and guest-visible Calendar changes ([#399](https://github.com/chrischall/gogcli-mcp/issues/399)) ([f1bea9b](https://github.com/chrischall/gogcli-mcp/commit/f1bea9ba9b37be40b61e8abaff889e3866883d9d))
* **gmail:** opt-in two-step confirmToken fallback for sends on clients without elicitation ([#396](https://github.com/chrischall/gogcli-mcp/issues/396)) ([0b11031](https://github.com/chrischall/gogcli-mcp/commit/0b11031124dc660cd85637fd2ea8f2cb2a6951a4))


### Bug Fixes

* **security:** stop the run and api_call escape hatches from skipping the new confirmations ([#401](https://github.com/chrischall/gogcli-mcp/issues/401)) ([34424c1](https://github.com/chrischall/gogcli-mcp/commit/34424c16146928988dc0eba524881666910718fb))


### Refactor

* **gmail:** reuse hasCommandWord in vetGmailRun ([#403](https://github.com/chrischall/gogcli-mcp/issues/403)) ([12893c7](https://github.com/chrischall/gogcli-mcp/commit/12893c7b65c8790c964d6b6b2809da14badacb10))

## [4.3.0](https://github.com/chrischall/gogcli-mcp/compare/v4.2.5...v4.3.0) (2026-09-23)


### Features

* **security:** confine local file paths to GOG_FILE_ROOTS and close the escape-hatch holes around the read-only switch and Gmail sending and forwarding ([#390](https://github.com/chrischall/gogcli-mcp/issues/390)) ([c4458d8](https://github.com/chrischall/gogcli-mcp/commit/c4458d8c6f50fe2d7ad8f12b933ae79bc3b68662))


### Bug Fixes

* **tools:** stop suggesting run-tool subcommands the tool refuses ([#393](https://github.com/chrischall/gogcli-mcp/issues/393)) ([c023e37](https://github.com/chrischall/gogcli-mcp/commit/c023e374dbd317896a2cc58a8b6e40c903772b9a))


### Documentation

* **run-path-guard:** keep assertRunPathsConfined's docblock on its own function ([#395](https://github.com/chrischall/gogcli-mcp/issues/395)) ([9c5a710](https://github.com/chrischall/gogcli-mcp/commit/9c5a7103984bf2ce179d46bb120eef603a033a35))

## [4.2.5](https://github.com/chrischall/gogcli-mcp/compare/v4.2.4...v4.2.5) (2026-09-22)


### Bug Fixes

* require gog 0.41.0 so Gmail thread searches stop returning partial results silently ([#388](https://github.com/chrischall/gogcli-mcp/issues/388)) ([2838811](https://github.com/chrischall/gogcli-mcp/commit/2838811305b1911f506c3add85fd1daa276f0ccf))

## [4.2.4](https://github.com/chrischall/gogcli-mcp/compare/v4.2.3...v4.2.4) (2026-09-21)


### Bug Fixes

* **tools:** annotate the 51 the safety profiles do not cover ([#384](https://github.com/chrischall/gogcli-mcp/issues/384)) ([cdae5b2](https://github.com/chrischall/gogcli-mcp/commit/cdae5b2e4840e6a54cdebd82fc645b7f321d1d26))


### Documentation

* AGENTS.md pointed at a directory that does not exist ([#386](https://github.com/chrischall/gogcli-mcp/issues/386)) ([d565f48](https://github.com/chrischall/gogcli-mcp/commit/d565f48f74ea41c537646b2c54008b7dd55598ac))

## [4.2.3](https://github.com/chrischall/gogcli-mcp/compare/v4.2.2...v4.2.3) (2026-09-20)


### Bug Fixes

* **tools:** classify every tool from gogcli's own safety profiles ([#381](https://github.com/chrischall/gogcli-mcp/issues/381)) ([44d7471](https://github.com/chrischall/gogcli-mcp/commit/44d7471bd397fbedef8b0c5faaf56cd82d3ad228))

## [4.2.2](https://github.com/chrischall/gogcli-mcp/compare/v4.2.1...v4.2.2) (2026-09-20)


### Bug Fixes

* **tools:** make the destructive hint mean something in Gmail ([#378](https://github.com/chrischall/gogcli-mcp/issues/378)) ([00092a3](https://github.com/chrischall/gogcli-mcp/commit/00092a3651932cacd97f2040c0c8393a287a6c35))

## [4.2.1](https://github.com/chrischall/gogcli-mcp/compare/v4.2.0...v4.2.1) (2026-09-20)


### Bug Fixes

* **gmail:** name the way through when a client cannot show the confirmation ([#375](https://github.com/chrischall/gogcli-mcp/issues/375)) ([7603c04](https://github.com/chrischall/gogcli-mcp/commit/7603c040f7fb10a882c59b24f36fc5e79c9124b8))

## [4.2.0](https://github.com/chrischall/gogcli-mcp/compare/v4.1.0...v4.2.0) (2026-09-20)


### Features

* **runner:** kill the gog child when the caller cancels ([#373](https://github.com/chrischall/gogcli-mcp/issues/373)) ([407f4df](https://github.com/chrischall/gogcli-mcp/commit/407f4dfc66c41f348a802b518211c5683354cd2b))

## [4.1.0](https://github.com/chrischall/gogcli-mcp/compare/v4.0.1...v4.1.0) (2026-09-19)


### Features

* **deps:** take mcp-utils 1.0.0 across all nine gogcli servers ([#369](https://github.com/chrischall/gogcli-mcp/issues/369)) ([9fe7524](https://github.com/chrischall/gogcli-mcp/commit/9fe752419316e6fca9fc5de5c837e3a90199f0a5))


### Bug Fixes

* **deps:** raise the manifest node floor to match mcp-utils 1.0.0 ([#371](https://github.com/chrischall/gogcli-mcp/issues/371)) ([1a600d6](https://github.com/chrischall/gogcli-mcp/commit/1a600d6565ecf9094912f9d8d02b5f4999694037))

## [4.0.1](https://github.com/chrischall/gogcli-mcp/compare/v4.0.0...v4.0.1) (2026-09-18)


### Bug Fixes

* **timestamps:** pin gog to the zone the wrapper reads its dates in ([#366](https://github.com/chrischall/gogcli-mcp/issues/366)) ([284d4af](https://github.com/chrischall/gogcli-mcp/commit/284d4aff2a76e66c29609d5cd0e4f0aacefd568b))

## [4.0.0](https://github.com/chrischall/gogcli-mcp/compare/v3.0.0...v4.0.0) (2026-09-18)


### ⚠ BREAKING CHANGES

* run hosted gog via mcp-host dependencies, retire Fly runner and Worker ([#361](https://github.com/chrischall/gogcli-mcp/issues/361))

### Features

* run hosted gog via mcp-host dependencies, retire Fly runner and Worker ([#361](https://github.com/chrischall/gogcli-mcp/issues/361)) ([357cefc](https://github.com/chrischall/gogcli-mcp/commit/357cefc333d85de75e67fde68950c12dd8ff12e9))


### Documentation

* describe the SDK and zod single-copy guards without the retired agents dep ([#365](https://github.com/chrischall/gogcli-mcp/issues/365)) ([006b566](https://github.com/chrischall/gogcli-mcp/commit/006b566ebf7f05fdfda3a63e9cc9c201d1e8a982))

## [3.0.0](https://github.com/chrischall/gogcli-mcp/compare/v2.30.0...v3.0.0) (2026-09-17)


### ⚠ BREAKING CHANGES

* **mcp:** the Gmail dispatch tools remove their `confirmed` input, exported MCP server types move from SDK v1 to the modular SDK v2 packages, and the legacy sessionful `/sse` Worker endpoint is removed in favor of `/mcp`.

### Features

* **mcp:** migrate confirmations to stateless SDK v2 ([#358](https://github.com/chrischall/gogcli-mcp/issues/358)) ([a0992e9](https://github.com/chrischall/gogcli-mcp/commit/a0992e997f5691e1f6cd7889dbb42c62b4d33a57))

## [2.30.0](https://github.com/chrischall/gogcli-mcp/compare/v2.29.1...v2.30.0) (2026-09-13)


### Features

* **gmail:** deliver an attachment as a signed URL an agent can curl ([#348](https://github.com/chrischall/gogcli-mcp/issues/348)) ([b3fbe31](https://github.com/chrischall/gogcli-mcp/commit/b3fbe3109c0133094fb32bb69d0d3dc5692e07d4))


### Bug Fixes

* **gmail:** sanitise the caller's messageId on every delivery path, not just the new one ([#351](https://github.com/chrischall/gogcli-mcp/issues/351)) ([7cd51ed](https://github.com/chrischall/gogcli-mcp/commit/7cd51edcb686c4e70c55a1fe28305cca279c8509))
* require gog 0.40.0 so inserts before row 1 and styled slide text replaces work ([#354](https://github.com/chrischall/gogcli-mcp/issues/354)) ([076ac17](https://github.com/chrischall/gogcli-mcp/commit/076ac17e11cb82ddadc3716320568dc1f87c801f))

## [2.29.1](https://github.com/chrischall/gogcli-mcp/compare/v2.29.0...v2.29.1) (2026-09-06)


### Bug Fixes

* require gog 0.39.1 so repeated page tokens cannot loop a paged read ([#334](https://github.com/chrischall/gogcli-mcp/issues/334)) ([ae74c8e](https://github.com/chrischall/gogcli-mcp/commit/ae74c8e4a58e48aba6c44b6288315c3968f342da))

## [2.29.0](https://github.com/chrischall/gogcli-mcp/compare/v2.28.0...v2.29.0) (2026-09-04)


### Features

* **drive,calendar:** compact view by default, 48% and 66% smaller ([#326](https://github.com/chrischall/gogcli-mcp/issues/326)) ([db0b144](https://github.com/chrischall/gogcli-mcp/commit/db0b1447f86ecce4a61fb16b9d83b38453bd1e4e))
* **drive:** compact view for search and get, ~28% smaller ([#328](https://github.com/chrischall/gogcli-mcp/issues/328)) ([0ccd90e](https://github.com/chrischall/gogcli-mcp/commit/0ccd90e292141496c7b9c86b056a630d4239a1d1))
* minify tool output, cutting a fifth off every gog response ([#324](https://github.com/chrischall/gogcli-mcp/issues/324)) ([bf90366](https://github.com/chrischall/gogcli-mcp/commit/bf90366b662fd55f4011590d34b6374702e208dc))


### Bug Fixes

* publish all nine package skills instead of one stale root skill ([#322](https://github.com/chrischall/gogcli-mcp/issues/322)) ([85ab6e1](https://github.com/chrischall/gogcli-mcp/commit/85ab6e1e468c6d44bf4503bdf88a19030d99eea1))


### Documentation

* **fly-runner:** stop restating the gog pin in the runner README ([#320](https://github.com/chrischall/gogcli-mcp/issues/320)) ([a11eebe](https://github.com/chrischall/gogcli-mcp/commit/a11eebe8dedc91b01e8fb6e041e8aa7e9c517fe2))

## [2.28.0](https://github.com/chrischall/gogcli-mcp/compare/v2.27.1...v2.28.0) (2026-09-04)


### Features

* **chat:** search Chat messages across every space and require gog 0.39.0 ([#318](https://github.com/chrischall/gogcli-mcp/issues/318)) ([c6f7da6](https://github.com/chrischall/gogcli-mcp/commit/c6f7da635bc700c81d64b0826f72efa93fe8cfd2))

## [2.27.1](https://github.com/chrischall/gogcli-mcp/compare/v2.27.0...v2.27.1) (2026-09-03)


### Bug Fixes

* require gog 0.38.3 so refresh anchors survive and paged reads stop cleanly ([#316](https://github.com/chrischall/gogcli-mcp/issues/316)) ([cd9c38b](https://github.com/chrischall/gogcli-mcp/commit/cd9c38b3f20aae7b2d1d824d6f7599c24750a7e4))

## [2.27.0](https://github.com/chrischall/gogcli-mcp/compare/v2.26.0...v2.27.0) (2026-08-29)


### Features

* **gmail:** reply from the base package so a reply keeps the original message ([#297](https://github.com/chrischall/gogcli-mcp/issues/297)) ([aa10800](https://github.com/chrischall/gogcli-mcp/commit/aa108004014b8152780af270bcaf61000e5965db))


### Documentation

* **gmail:** correct the base tool counts and restore the reply cross-references ([#300](https://github.com/chrischall/gogcli-mcp/issues/300)) ([7ac7da2](https://github.com/chrischall/gogcli-mcp/commit/7ac7da2c7d3e634da75225491b3850eeb5f12701))

## [2.26.0](https://github.com/chrischall/gogcli-mcp/compare/v2.25.0...v2.26.0) (2026-08-26)


### Features

* add Google Chat and Apps Script tools, Connected Sheets writes, and calendar reminders ([#286](https://github.com/chrischall/gogcli-mcp/issues/286)) ([1f1751b](https://github.com/chrischall/gogcli-mcp/commit/1f1751b9e2d22ccdb8525857bb56f17e4a634690))


### Bug Fixes

* correct the gog timezone help and tie the version pins together ([#287](https://github.com/chrischall/gogcli-mcp/issues/287)) ([456489b](https://github.com/chrischall/gogcli-mcp/commit/456489b1b93a06f38576ac8fd9dd407d4880873f))
* **gmail:** stop a multi-page search when Google repeats a page cursor ([#288](https://github.com/chrischall/gogcli-mcp/issues/288)) ([b3546c7](https://github.com/chrischall/gogcli-mcp/commit/b3546c7f9058013d62bd3564733b49b4c0f57d61))
* pin @types/node at the workspace root so every package resolves it ([#293](https://github.com/chrischall/gogcli-mcp/issues/293)) ([7490065](https://github.com/chrischall/gogcli-mcp/commit/7490065f9bb09260d47942f8fab49671b2d766d2))
* **release-please:** give the release PR the fleet's title scope ([#295](https://github.com/chrischall/gogcli-mcp/issues/295)) ([337506c](https://github.com/chrischall/gogcli-mcp/commit/337506c0485c585395970891ace9c429695a5317))


### Documentation

* correct the stale tool counts, and type the Chat sort order as an enum ([#292](https://github.com/chrischall/gogcli-mcp/issues/292)) ([0ec3470](https://github.com/chrischall/gogcli-mcp/commit/0ec3470a867b8cbf61a32e85a064cf878a807d6d))

## [2.25.0](https://github.com/chrischall/gogcli-mcp/compare/v2.24.0...v2.25.0) (2026-08-16)


### Features

* **gmail,drive:** attach caller-side bytes; fix base64 attachment corruption ([#276](https://github.com/chrischall/gogcli-mcp/issues/276)) ([35aa589](https://github.com/chrischall/gogcli-mcp/commit/35aa58975ad6b045d11f287618439d5d56b3e0f2))


### Bug Fixes

* **gmail:** count the message body against the attachment size budget ([#279](https://github.com/chrischall/gogcli-mcp/issues/279)) ([dd504a2](https://github.com/chrischall/gogcli-mcp/commit/dd504a28cbc368bb2585b056684c32ad8929502b))

## [2.24.0](https://github.com/chrischall/gogcli-mcp/compare/v2.23.2...v2.24.0) (2026-08-14)


### Features

* adopt gogcli 0.37.0 — Connected Sheets, draft reply/forward, sanitized get ([#272](https://github.com/chrischall/gogcli-mcp/issues/272)) ([55fe05d](https://github.com/chrischall/gogcli-mcp/commit/55fe05d1b9e25a0723400e1a13db212985af46e0))


### Documentation

* correct the tool counts and the window-flag test the 0.37.0 review flagged ([#275](https://github.com/chrischall/gogcli-mcp/issues/275)) ([6a1cb68](https://github.com/chrischall/gogcli-mcp/commit/6a1cb68092651fa9f5a4cdb0dfed4e7c14134c93))

## [2.23.2](https://github.com/chrischall/gogcli-mcp/compare/v2.23.1...v2.23.2) (2026-08-13)


### Bug Fixes

* **gmail:** make truncation loud, results newest-first, and pagination usable ([#268](https://github.com/chrischall/gogcli-mcp/issues/268)) ([3726ab9](https://github.com/chrischall/gogcli-mcp/commit/3726ab999a2821da1404fc5aeb185a6e75583c74))
* **gmail:** point the paging advice at pageToken, not the deprecated alias ([#271](https://github.com/chrischall/gogcli-mcp/issues/271)) ([835d50c](https://github.com/chrischall/gogcli-mcp/commit/835d50c625f385e0a42f9a638102a2420109dc02))

## [2.23.1](https://github.com/chrischall/gogcli-mcp/compare/v2.23.0...v2.23.1) (2026-08-10)


### Bug Fixes

* **gmail:** only call a failed read-back a fork when it looks like one ([#265](https://github.com/chrischall/gogcli-mcp/issues/265)) ([26b4870](https://github.com/chrischall/gogcli-mcp/commit/26b48706ad5b195df2adaded5e01e44638761939))

## [2.23.0](https://github.com/chrischall/gogcli-mcp/compare/v2.22.0...v2.23.0) (2026-08-10)


### Features

* **gmail:** make Apple Mail draft forks visible and cheap to reconcile ([#260](https://github.com/chrischall/gogcli-mcp/issues/260)) ([f29a05f](https://github.com/chrischall/gogcli-mcp/commit/f29a05fb86e4afd329b336b5e78a3bf0c6af7cc1))


### Bug Fixes

* **gmail:** stop a failed read-back from reporting a successful write as lost ([#263](https://github.com/chrischall/gogcli-mcp/issues/263)) ([dd9dde7](https://github.com/chrischall/gogcli-mcp/commit/dd9dde7bbbde3650ccfcd2aa5d33d9892d50963c))

## [2.22.0](https://github.com/chrischall/gogcli-mcp/compare/v2.21.1...v2.22.0) (2026-08-09)


### Features

* stable Gmail attachment indexes, EML import, conditional Drive replace, located doc comments ([#251](https://github.com/chrischall/gogcli-mcp/issues/251)) ([f043278](https://github.com/chrischall/gogcli-mcp/commit/f0432780c2502da7a6a3427c05a0b82fd5d3d361))


### Bug Fixes

* **connector:** tell unreachable backends from bad keys, and measure Google ([#256](https://github.com/chrischall/gogcli-mcp/issues/256)) ([407a592](https://github.com/chrischall/gogcli-mcp/commit/407a59246efda60e9f93834d4c7b5e5918861f59))
* **gmail:** resolve an attachment by its declared index, not its array slot ([#254](https://github.com/chrischall/gogcli-mcp/issues/254)) ([9ae34f5](https://github.com/chrischall/gogcli-mcp/commit/9ae34f57e0c40bb5df14ff87941727b210cb025e))
* **runner:** give the Google probe the flags nothing injects for it ([#259](https://github.com/chrischall/gogcli-mcp/issues/259)) ([171c7f0](https://github.com/chrischall/gogcli-mcp/commit/171c7f02090ab6eded3c4ea9af612d0d26879816))
* **runner:** install the gog version the wrapper actually requires ([#257](https://github.com/chrischall/gogcli-mcp/issues/257)) ([44681ed](https://github.com/chrischall/gogcli-mcp/commit/44681ed1b0b924864b533a436ee2a854c5480af9))

## [2.21.1](https://github.com/chrischall/gogcli-mcp/compare/v2.21.0...v2.21.1) (2026-08-09)


### Bug Fixes

* **auth:** restore matching on the canonical Google 401 shape ([#250](https://github.com/chrischall/gogcli-mcp/issues/250)) ([4a648a5](https://github.com/chrischall/gogcli-mcp/commit/4a648a5ac57e7c86e77f6274a2696f1f86dc3e83))
* **connector:** re-mint rejected Google tokens and stop blaming a healthy account for runner faults ([#245](https://github.com/chrischall/gogcli-mcp/issues/245)) ([bea6fa4](https://github.com/chrischall/gogcli-mcp/commit/bea6fa4d44c5f25594ba714d7ae0ca04516e55f9))
* **gmail:** expose clearReplyContext on draft update, require gog 0.35.0 ([#215](https://github.com/chrischall/gogcli-mcp/issues/215)) ([6cac6ae](https://github.com/chrischall/gogcli-mcp/commit/6cac6ae4f4554e6818dddd65d9572853c1d5c826))

## [2.21.0](https://github.com/chrischall/gogcli-mcp/compare/v2.20.0...v2.21.0) (2026-08-09)


### Features

* **runner:** mint access tokens from a stored refresh token, so a gog identity belongs to the registration ([#242](https://github.com/chrischall/gogcli-mcp/issues/242)) ([284eef4](https://github.com/chrischall/gogcli-mcp/commit/284eef4832cfbb7a6840a666f779f6c03840d89c))


### Bug Fixes

* **auth:** stop reporting a rate limit as a dead credential, and stop implying auth_list proves liveness ([#244](https://github.com/chrischall/gogcli-mcp/issues/244)) ([e7f84c0](https://github.com/chrischall/gogcli-mcp/commit/e7f84c0f71177fccbc9314e04a9c7ddd25445d0c))
* **deps:** dedupe @chrischall/mcp-utils so sub-package bundles stop inlining it twice ([#240](https://github.com/chrischall/gogcli-mcp/issues/240)) ([69b0bcb](https://github.com/chrischall/gogcli-mcp/commit/69b0bcbdd3ed373ec0544593c98baf0e5bf2f828))
* **deps:** take @modelcontextprotocol/sdk 1.30 by deduping the tree to one copy ([#237](https://github.com/chrischall/gogcli-mcp/issues/237)) ([0c5fa42](https://github.com/chrischall/gogcli-mcp/commit/0c5fa42b7054ecf07b50cdbc5d4b719b29a0cf59))

## [2.20.0](https://github.com/chrischall/gogcli-mcp/compare/v2.19.2...v2.20.0) (2026-08-09)


### Features

* **runner:** let a request carry its own GOG_ACCESS_TOKEN, so a hosted gog acts as its caller ([#235](https://github.com/chrischall/gogcli-mcp/issues/235)) ([74e5a83](https://github.com/chrischall/gogcli-mcp/commit/74e5a83eccda3b2819828aec3da84cb246882ed4))

## [2.19.2](https://github.com/chrischall/gogcli-mcp/compare/v2.19.1...v2.19.2) (2026-08-09)


### Bug Fixes

* **runner:** a hosted gog MCP ignored its backend and spawned a binary that isn't there ([#233](https://github.com/chrischall/gogcli-mcp/issues/233)) ([136a90c](https://github.com/chrischall/gogcli-mcp/commit/136a90cc75d78ae7c7685efb75c0d1a943787d02))

## [2.19.1](https://github.com/chrischall/gogcli-mcp/compare/v2.19.0...v2.19.1) (2026-08-08)


### Bug Fixes

* **runner:** wire the remote gog executor into every package bin ([#231](https://github.com/chrischall/gogcli-mcp/issues/231)) ([56dbb19](https://github.com/chrischall/gogcli-mcp/commit/56dbb19418b8c6e1ff08528779e2b90d136b0ccc))

## [2.19.0](https://github.com/chrischall/gogcli-mcp/compare/v2.18.4...v2.19.0) (2026-08-07)


### Features

* **runner:** let a stdio server run gog on the Fly backend ([#225](https://github.com/chrischall/gogcli-mcp/issues/225)) ([16f7f1b](https://github.com/chrischall/gogcli-mcp/commit/16f7f1b217abc74809e6c992dde7f430b654d55a))


### Refactor

* **runner:** use the shared env reader, and reach it through the barrel ([#228](https://github.com/chrischall/gogcli-mcp/issues/228)) ([dcd93ed](https://github.com/chrischall/gogcli-mcp/commit/dcd93ed5824372c29c385ad328462bf8c328b601))

## [2.18.4](https://github.com/chrischall/gogcli-mcp/compare/v2.18.3...v2.18.4) (2026-07-28)


### Bug Fixes

* emit every timestamp with an explicit offset and a display value ([#216](https://github.com/chrischall/gogcli-mcp/issues/216)) ([a33d8ad](https://github.com/chrischall/gogcli-mcp/commit/a33d8ad28ff7011b601c9832a2045a7868137760)), closes [#217](https://github.com/chrischall/gogcli-mcp/issues/217)

## [2.18.3](https://github.com/chrischall/gogcli-mcp/compare/v2.18.2...v2.18.3) (2026-07-27)


### Bug Fixes

* **drive:** name the text fallback when a host won't render the bytes ([#213](https://github.com/chrischall/gogcli-mcp/issues/213)) ([9edfbbb](https://github.com/chrischall/gogcli-mcp/commit/9edfbbbe0efb0b3030166c79272c9fa1d6918b7a))

## [2.18.2](https://github.com/chrischall/gogcli-mcp/compare/v2.18.1...v2.18.2) (2026-07-27)


### Bug Fixes

* harden seed-auth, guard a non-Error throw, extend the OCR timeout ([#211](https://github.com/chrischall/gogcli-mcp/issues/211)) ([9b4d602](https://github.com/chrischall/gogcli-mcp/commit/9b4d6023be78b834110020f5daae3133effad871))

## [2.18.1](https://github.com/chrischall/gogcli-mcp/compare/v2.18.0...v2.18.1) (2026-07-27)


### Bug Fixes

* **deps:** require @chrischall/mcp-connector &gt;=1.1.1 ([#207](https://github.com/chrischall/gogcli-mcp/issues/207)) ([5c34ae2](https://github.com/chrischall/gogcli-mcp/commit/5c34ae2991c17c6898c2563195e748c109cf2045))

## [2.18.0](https://github.com/chrischall/gogcli-mcp/compare/v2.17.0...v2.18.0) (2026-07-27)


### Features

* **drive:** read PDF/file content as text or bytes, not just a webViewLink ([#200](https://github.com/chrischall/gogcli-mcp/issues/200)) ([158687b](https://github.com/chrischall/gogcli-mcp/commit/158687b7460a4275835eed6876d9b51f554e6952))


### Bug Fixes

* **auth:** default re-auth to least-privilege per-service scopes ([#196](https://github.com/chrischall/gogcli-mcp/issues/196)) ([775d08d](https://github.com/chrischall/gogcli-mcp/commit/775d08dc1b7929b866c1513f71c74512eeef0b93))

## [2.17.0](https://github.com/chrischall/gogcli-mcp/compare/v2.16.7...v2.17.0) (2026-07-24)


### Features

* **auth:** diagnose invalid_grant, add live health check + headless re-auth ([#194](https://github.com/chrischall/gogcli-mcp/issues/194)) ([20d64a9](https://github.com/chrischall/gogcli-mcp/commit/20d64a912f7c2edb81f655278180be9e0ea0bed2))

## [2.16.7](https://github.com/chrischall/gogcli-mcp/compare/v2.16.6...v2.16.7) (2026-07-22)


### Bug Fixes

* **gmail:** make every fetched attachment reachable, with its real name ([#190](https://github.com/chrischall/gogcli-mcp/issues/190)) ([cd90911](https://github.com/chrischall/gogcli-mcp/commit/cd90911df8278775bcc8d74a9a9e09ecec052c44))
* **gmail:** surface the ignored-out note on every delivery path ([#193](https://github.com/chrischall/gogcli-mcp/issues/193)) ([cd32e36](https://github.com/chrischall/gogcli-mcp/commit/cd32e36de3d2cede71f4ef5d2af6f3d4c975c6dc))

## [2.16.6](https://github.com/chrischall/gogcli-mcp/compare/v2.16.5...v2.16.6) (2026-07-22)


### Bug Fixes

* **gmail:** keep bodies up to 4096 bytes inline to preserve trailing newlines ([#188](https://github.com/chrischall/gogcli-mcp/issues/188)) ([acd7f75](https://github.com/chrischall/gogcli-mcp/commit/acd7f754e712f65ea8e50ee11227dd3b5384d9d1))

## [2.16.5](https://github.com/chrischall/gogcli-mcp/compare/v2.16.4...v2.16.5) (2026-07-21)


### Bug Fixes

* lift the 4096-char cap on email bodies and other large payloads ([#185](https://github.com/chrischall/gogcli-mcp/issues/185)) ([acbe74a](https://github.com/chrischall/gogcli-mcp/commit/acbe74a52244008e41f40d0573b9180430c41524))

## [2.16.4](https://github.com/chrischall/gogcli-mcp/compare/v2.16.3...v2.16.4) (2026-07-20)


### Bug Fixes

* **connector:** stop reporting gog failures as 502 so they stop looking transient ([#174](https://github.com/chrischall/gogcli-mcp/issues/174)) ([1867154](https://github.com/chrischall/gogcli-mcp/commit/18671543d73f8c2844ea5cda4b3171fdc2dc89b4))

## [2.16.3](https://github.com/chrischall/gogcli-mcp/compare/v2.16.2...v2.16.3) (2026-07-19)


### Bug Fixes

* **connector:** arm a client-side deadline on the Fly executor ([#171](https://github.com/chrischall/gogcli-mcp/issues/171)) ([1df64f9](https://github.com/chrischall/gogcli-mcp/commit/1df64f99d86f5d02c95e1eb24ef009d5051140f9))
* **connector:** drain in-flight requests so Gmail attachments stop 502ing ([#167](https://github.com/chrischall/gogcli-mcp/issues/167)) ([fa8933a](https://github.com/chrischall/gogcli-mcp/commit/fa8933a6d90f6e84f9033039c28ed4f9611be84e))

## [2.16.2](https://github.com/chrischall/gogcli-mcp/compare/v2.16.1...v2.16.2) (2026-07-19)


### Bug Fixes

* **deps:** move to workers-oauth-provider 0.8.x ([#165](https://github.com/chrischall/gogcli-mcp/issues/165)) ([82ee88a](https://github.com/chrischall/gogcli-mcp/commit/82ee88abce007c92e9f8689cb5cf595f8993b678))

## [2.16.1](https://github.com/chrischall/gogcli-mcp/compare/v2.16.0...v2.16.1) (2026-07-19)


### Documentation

* replace duplicated fleet policy with a pointer ([#161](https://github.com/chrischall/gogcli-mcp/issues/161)) ([58a7657](https://github.com/chrischall/gogcli-mcp/commit/58a765747ca6695a899e8f71f185383009364e42))

## [2.16.0](https://github.com/chrischall/gogcli-mcp/compare/v2.15.0...v2.16.0) (2026-07-18)


### Features

* **gmail:** deliver attachment contents inline or via Drive ([#159](https://github.com/chrischall/gogcli-mcp/issues/159)) ([149ee78](https://github.com/chrischall/gogcli-mcp/commit/149ee7883766ae6b7db63386902dd9ef3675ce54))

## [2.15.0](https://github.com/chrischall/gogcli-mcp/compare/v2.14.0...v2.15.0) (2026-07-17)


### Features

* **connector:** add claude.ai remote connector (CF Worker + Fly gog backend) ([#153](https://github.com/chrischall/gogcli-mcp/issues/153)) ([2caed49](https://github.com/chrischall/gogcli-mcp/commit/2caed494123746ed30d2b1503e93dc9d89115f46))
* **connector:** add per-service MCP paths exposing each service's extended tools ([#157](https://github.com/chrischall/gogcli-mcp/issues/157)) ([8a50703](https://github.com/chrischall/gogcli-mcp/commit/8a50703b73f8aab165a23d02d008a46879a3ac4d))


### Refactor

* **runner:** inject gog execution behind an AsyncLocalStorage executor seam ([#149](https://github.com/chrischall/gogcli-mcp/issues/149)) ([199614c](https://github.com/chrischall/gogcli-mcp/commit/199614ccdee5419f86fd1042efed55d465e535a9))

## [2.14.0](https://github.com/chrischall/gogcli-mcp/compare/v2.13.0...v2.14.0) (2026-07-17)


### Features

* catch up to gog 0.34.1 (drive recursive sync push, gmail inline attachments, calendar remove-meet) ([#147](https://github.com/chrischall/gogcli-mcp/issues/147)) ([39598d1](https://github.com/chrischall/gogcli-mcp/commit/39598d153f895e6c0f67aa3f4e6da0c825eccafa))

## [2.13.0](https://github.com/chrischall/gogcli-mcp/compare/v2.12.1...v2.13.0) (2026-07-11)


### Features

* catch up to gog 0.34.0 (calendar timezone, docs chips, sheets filters + gradients) ([#141](https://github.com/chrischall/gogcli-mcp/issues/141)) ([1a5b020](https://github.com/chrischall/gogcli-mcp/commit/1a5b02076923303a36716d667711341cec5ef028))

## [2.12.1](https://github.com/chrischall/gogcli-mcp/compare/v2.12.0...v2.12.1) (2026-07-07)


### Bug Fixes

* append --force after --dry-run in gog api tool ([#139](https://github.com/chrischall/gogcli-mcp/issues/139)) ([3bf6830](https://github.com/chrischall/gogcli-mcp/commit/3bf68309795eae5468cdea682813e70810fa12a7))
* **security:** redact gog run success output and stop advertising token dump ([#138](https://github.com/chrischall/gogcli-mcp/issues/138)) ([2eb2ca6](https://github.com/chrischall/gogcli-mcp/commit/2eb2ca6a8340c65e350f5e4a55bf4a4addd3fb22))


### Refactor

* adopt @chrischall/mcp-utils (bootstrap, results, redaction, env, test harness) ([#135](https://github.com/chrischall/gogcli-mcp/issues/135)) ([8cceefe](https://github.com/chrischall/gogcli-mcp/commit/8cceefea109c19698063a6b9df04d8f308ef774f))


### Documentation

* document first-party dependency-bump label exception ([#140](https://github.com/chrischall/gogcli-mcp/issues/140)) ([e4889ec](https://github.com/chrischall/gogcli-mcp/commit/e4889ecd86ba9b1b4e750adc185be74c8cc12845))

## [2.12.0](https://github.com/chrischall/gogcli-mcp/compare/v2.11.0...v2.12.0) (2026-07-05)


### Features

* **docs:** wrap gog 0.32.0 suggestions listing and paragraph spacing mode ([#130](https://github.com/chrischall/gogcli-mcp/issues/130)) ([4ece479](https://github.com/chrischall/gogcli-mcp/commit/4ece4790037622e1d3828b815dc63dcb4e49d783))


### Bug Fixes

* pass --force to gated destructive gog commands so they work non-interactively ([#132](https://github.com/chrischall/gogcli-mcp/issues/132)) ([6b24435](https://github.com/chrischall/gogcli-mcp/commit/6b244355789645678310ce5a9dd86bb5f4d52a89))

## [2.11.0](https://github.com/chrischall/gogcli-mcp/compare/v2.10.0...v2.11.0) (2026-07-03)


### Features

* **calendar:** wrap gog 0.31.1 changed-events listing and attendee modifiers ([#128](https://github.com/chrischall/gogcli-mcp/issues/128)) ([f834048](https://github.com/chrischall/gogcli-mcp/commit/f83404843718168faf1297b0ee3d933a763324c6))

## [2.10.0](https://github.com/chrischall/gogcli-mcp/compare/v2.9.0...v2.10.0) (2026-06-25)


### Features

* **docs:** wrap gog 0.30 docs authoring ([#119](https://github.com/chrischall/gogcli-mcp/issues/119)) ([5262a67](https://github.com/chrischall/gogcli-mcp/commit/5262a67e71505e6f91c257eb7da193eed933af36))
* generic Google API access + readonly safety ([#123](https://github.com/chrischall/gogcli-mcp/issues/123)) ([6eed43f](https://github.com/chrischall/gogcli-mcp/commit/6eed43f91709b27c11121d2913ae24b6124524c8))
* **slides:** wrap gog 0.29 native authoring — reads, text, slides, shapes ([#121](https://github.com/chrischall/gogcli-mcp/issues/121)) ([7a862dd](https://github.com/chrischall/gogcli-mcp/commit/7a862ddcbbe8bc7f2a3da86d2dd9ef5d81b95f0c))
* **slides:** wrap gog 0.29 slides tables ([#122](https://github.com/chrischall/gogcli-mcp/issues/122)) ([3aaacea](https://github.com/chrischall/gogcli-mcp/commit/3aaaceae99ca18cc03165514799c23e2b61ac0bb))
* **tools:** catch up to gog v0.31.0 ([#117](https://github.com/chrischall/gogcli-mcp/issues/117)) ([97029f2](https://github.com/chrischall/gogcli-mcp/commit/97029f2a54f3f6ad5cec34e12fcc6fee7bf5b797))


### Bug Fixes

* **tools:** pass --force to delete tools gog refuses non-interactively ([#125](https://github.com/chrischall/gogcli-mcp/issues/125)) ([412003b](https://github.com/chrischall/gogcli-mcp/commit/412003bfab6695c17f2d4f7dd5c302801819e4c8))


### Documentation

* **docs:** clarify footnote segment ID source in segment param ([#124](https://github.com/chrischall/gogcli-mcp/issues/124)) ([ccb6a77](https://github.com/chrischall/gogcli-mcp/commit/ccb6a7748ee5ed016dab3ec4941e63d3a767fe7e))
* document the --force gotcha for gated deletes ([#126](https://github.com/chrischall/gogcli-mcp/issues/126)) ([9ebaad4](https://github.com/chrischall/gogcli-mcp/commit/9ebaad443c86f1531f9119d5160463b8baa90985))

## [2.9.0](https://github.com/chrischall/gogcli-mcp/compare/v2.8.0...v2.9.0) (2026-06-15)


### Features

* **gmail:** catch up to gog v0.27.0 — first-class reply / reply-all ([#110](https://github.com/chrischall/gogcli-mcp/issues/110)) ([a6148b9](https://github.com/chrischall/gogcli-mcp/commit/a6148b976df072cb9e6cabcad4ae5e74c44d5a6d))
* **tools:** catch up to gog v0.26.0 — calendar unsubscribe/delete-calendar, gmail draft HTML-file ([#108](https://github.com/chrischall/gogcli-mcp/issues/108)) ([2ba9e4c](https://github.com/chrischall/gogcli-mcp/commit/2ba9e4cbed76460390f746189642d1e49363f238))
* **tools:** catch up to gog v0.28.0 — contacts dedupe --apply, gmail draft reply-all ([#112](https://github.com/chrischall/gogcli-mcp/issues/112)) ([d7521ae](https://github.com/chrischall/gogcli-mcp/commit/d7521aea963f21e1143d9714449f72222d8059bf))


### Documentation

* bump pr-workflow marker to v2 ([#106](https://github.com/chrischall/gogcli-mcp/issues/106)) ([781fa5a](https://github.com/chrischall/gogcli-mcp/commit/781fa5ab65c65eac50b4704e25001c3cf3e79e4c))
* document auto-review follow-up issue convention ([#111](https://github.com/chrischall/gogcli-mcp/issues/111)) ([a7a658f](https://github.com/chrischall/gogcli-mcp/commit/a7a658f4966f9ca2e6d77160dc1815f3b205dcdb))

## [2.8.0](https://github.com/chrischall/gogcli-mcp/compare/v2.7.1...v2.8.0) (2026-06-12)


### Features

* **tools:** catch up to gog v0.25.0 — Docs request batches, gmail thread archive, drive shortcuts ([#101](https://github.com/chrischall/gogcli-mcp/issues/101)) ([d551989](https://github.com/chrischall/gogcli-mcp/commit/d551989304defb99b4cadcea99692a644d85c116))

## [2.7.1](https://github.com/chrischall/gogcli-mcp/compare/v2.7.0...v2.7.1) (2026-06-11)


### Bug Fixes

* bot PRs bypass the CI gate unconditionally (upstream curtaincall[#86](https://github.com/chrischall/gogcli-mcp/issues/86) review) ([#100](https://github.com/chrischall/gogcli-mcp/issues/100)) ([04ce65e](https://github.com/chrischall/gogcli-mcp/commit/04ce65e3d2acb9656113ac598f1abd840a7d90af))


### Documentation

* add MIT LICENSE file ([#96](https://github.com/chrischall/gogcli-mcp/issues/96)) ([c8acf64](https://github.com/chrischall/gogcli-mcp/commit/c8acf642148869268c3c74feb853f54229a07401))
* **readme:** add CI, npm version, coverage, and license badges ([#94](https://github.com/chrischall/gogcli-mcp/issues/94)) ([4a77d1f](https://github.com/chrischall/gogcli-mcp/commit/4a77d1fb5db0704dea31cca5eed1091fcd11f61f))

## [2.7.0](https://github.com/chrischall/gogcli-mcp/compare/v2.6.1...v2.7.0) (2026-06-11)


### Features

* **tools:** catch up to gog v0.24.0 — sheets validation, docs table CRUD & named ranges, drive revisions ([#92](https://github.com/chrischall/gogcli-mcp/issues/92)) ([dcfdfe1](https://github.com/chrischall/gogcli-mcp/commit/dcfdfe15c51655921525b223ff6d4ae56c453320))

## [2.6.1](https://github.com/chrischall/gogcli-mcp/compare/v2.6.0...v2.6.1) (2026-06-09)


### Bug Fixes

* **sheets:** correct off-by-one in gog_sheets_insert start index ([#89](https://github.com/chrischall/gogcli-mcp/issues/89)) ([f59970a](https://github.com/chrischall/gogcli-mcp/commit/f59970accad170bf3dd6d9c31824a57a8bf47fc7))

## [2.6.0](https://github.com/chrischall/gogcli-mcp/compare/v2.5.0...v2.6.0) (2026-06-09)


### Features

* **sheets:** preserve data on table delete + add snapshot & batch-link tools ([#86](https://github.com/chrischall/gogcli-mcp/issues/86)) ([4ba775b](https://github.com/chrischall/gogcli-mcp/commit/4ba775b932bb768ebea2f470db80933a9de50209))
* **tools:** catch up to gog v0.23.0 — table-delete guard, link/anchor docs flags, new tools ([#88](https://github.com/chrischall/gogcli-mcp/issues/88)) ([d8cb5b6](https://github.com/chrischall/gogcli-mcp/commit/d8cb5b61938619ea4d0e95b7f07649fe285d531f))

## [2.5.0](https://github.com/chrischall/gogcli-mcp/compare/v2.4.1...v2.5.0) (2026-06-07)


### Features

* **gmail:** add attachments (attach) to gog_gmail_send ([#80](https://github.com/chrischall/gogcli-mcp/issues/80)) ([2155f91](https://github.com/chrischall/gogcli-mcp/commit/2155f9115b81e22cfd9b762c7ba0f69f73b42d04))
* **tools:** catch up to gog v0.22.0 — drafts threading, code style, comment --since ([#85](https://github.com/chrischall/gogcli-mcp/issues/85)) ([3f455d6](https://github.com/chrischall/gogcli-mcp/commit/3f455d61eebc0a729adbcaacb7bc4e16d3ddacfe))

## [2.4.1](https://github.com/chrischall/gogcli-mcp/compare/v2.4.0...v2.4.1) (2026-06-02)


### Bug Fixes

* **gmail:** add replyToThreadId so draft replies thread to the right message ([#75](https://github.com/chrischall/gogcli-mcp/issues/75)) ([0de0ac6](https://github.com/chrischall/gogcli-mcp/commit/0de0ac6fb8d95763d741049b30c4a1e7ade56ac3))

## [2.4.0](https://github.com/chrischall/gogcli-mcp/compare/v2.3.0...v2.4.0) (2026-06-01)


### Features

* **tools:** wrap notable gog v0.20.0 commands across sheets/docs/gmail ([#72](https://github.com/chrischall/gogcli-mcp/issues/72)) ([862b487](https://github.com/chrischall/gogcli-mcp/commit/862b487c73f0fde254c1ef1af826e1c1bd13b2f4))


### Documentation

* **sheets:** clarify gog_sheets_batch_update [@file](https://github.com/file) resolves on the gog server ([#68](https://github.com/chrischall/gogcli-mcp/issues/68)) ([9beae7d](https://github.com/chrischall/gogcli-mcp/commit/9beae7d55e4b92e6a40193dcc401ffc770806ec8))

## [2.3.0](https://github.com/chrischall/gogcli-mcp/compare/v2.2.0...v2.3.0) (2026-05-30)


### Features

* **tools:** catch up to gog v0.19.0 — 61 new tools across 6 services ([#64](https://github.com/chrischall/gogcli-mcp/issues/64)) ([ee523c5](https://github.com/chrischall/gogcli-mcp/commit/ee523c56d5c764aec9c8fb6eec188ff57a55ab5a))

## [2.2.0](https://github.com/chrischall/gogcli-mcp/compare/v2.1.0...v2.2.0) (2026-05-30)


### Features

* **sheets:** warn when DATE/DATE_TIME format applied to small integers ([#46](https://github.com/chrischall/gogcli-mcp/issues/46)) ([623c432](https://github.com/chrischall/gogcli-mcp/commit/623c432998d94875706733d4140b346de74ef9d8))


### Bug Fixes

* **ci:** auto-merge arm guards ([#49](https://github.com/chrischall/gogcli-mcp/issues/49)) ([8b4598c](https://github.com/chrischall/gogcli-mcp/commit/8b4598cf7b800aad1cd5c69df5763f249bb1b1f8))
* **release-please:** collapse to a single root component for reliable tagging ([#58](https://github.com/chrischall/gogcli-mcp/issues/58)) ([8d6d880](https://github.com/chrischall/gogcli-mcp/commit/8d6d880f14dd6923af82e3c4ca1aa9b35fd7695d))
* **release-please:** match the versionless grouped release-PR title for tagging ([#56](https://github.com/chrischall/gogcli-mcp/issues/56)) ([fc288f0](https://github.com/chrischall/gogcli-mcp/commit/fc288f03f630ec1ba4052924c44c7bbf1f24a16f))
* **release-please:** parse version from the release-PR title ([#57](https://github.com/chrischall/gogcli-mcp/issues/57)) ([c892fad](https://github.com/chrischall/gogcli-mcp/commit/c892fad0c035ab78cc77a656acfd3e220d6e91eb))
* **release-please:** version the grouped release-PR title so it can be tagged ([#55](https://github.com/chrischall/gogcli-mcp/issues/55)) ([e3cb664](https://github.com/chrischall/gogcli-mcp/commit/e3cb66480e78e6317fc03aada0b56ec25b84a0c3))
* **sheets:** gog_sheets_insert with after:true now actually shifts the insertion point ([#44](https://github.com/chrischall/gogcli-mcp/issues/44)) ([a766d80](https://github.com/chrischall/gogcli-mcp/commit/a766d8065993e764a8ed35965e506af472eafa89))


### Documentation

* **claude:** warn against opening PRs before the feature is done ([#41](https://github.com/chrischall/gogcli-mcp/issues/41)) ([86a13a4](https://github.com/chrischall/gogcli-mcp/commit/86a13a4426677505d5a143cad22f49f73b2e739e))
* require Conventional Commit PR titles so release-please picks up changes ([#53](https://github.com/chrischall/gogcli-mcp/issues/53)) ([89b1170](https://github.com/chrischall/gogcli-mcp/commit/89b1170b798d222a5b650cb7b68f4c7c954a1630))
