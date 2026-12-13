# Spec Delta

## MODIFIED Requirements

### Requirement: Web and external-directory tools are role-scoped

The baseline SHALL deny `webfetch` and `websearch` and re-allow both for `algorithm-scout`,
`algorithm-prototyper`, `algorithm-reviewer`, `algorithm-education-reviewer`, and
`blog-researcher`. It SHALL re-allow `webfetch` only for `blog-editor`. It SHALL deny
`external_directory` and re-allow it only for the scratch roles: `algorithm-prototyper`,
`algorithm-evidence-verifier`, `explainer-plan-reviewer`, and `sd-plan-reviewer`.

#### Scenario: Research agent searches the web

- **WHEN** `algorithm-scout` uses `websearch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog researcher searches the web

- **WHEN** `blog-researcher` uses `websearch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog researcher fetches a page

- **WHEN** `blog-researcher` uses `webfetch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog editor fetches a cited page

- **WHEN** `blog-editor` uses `webfetch`
- **THEN** the configured permission decision is allow

#### Scenario: Blog editor tries web search

- **WHEN** `blog-editor` uses `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Blog writer searches the web

- **WHEN** `blog-writer` uses `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Blog brainstormer searches the web

- **WHEN** `blog-brainstormer` uses `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Scratch role uses an external directory

- **WHEN** `algorithm-prototyper` uses `external_directory` for
  `/tmp/opencode/research`
- **THEN** the configured permission decision is allow

#### Scenario: Non-scratch role uses an external directory

- **WHEN** `algorithm-reviewer` uses `external_directory`
- **THEN** the configured permission decision is deny
