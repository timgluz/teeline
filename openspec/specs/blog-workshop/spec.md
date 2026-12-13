# blog-workshop Specification

## Purpose

Defines the conditional research stage that grounds a chosen blog angle in cited sources before
drafting, keeping the writer repository-first and web-free and giving the editor a ledger to
verify external claims against.

## Requirements

### Requirement: Conditional research stage

The blog workshop SHALL support a research stage between angle selection and drafting. The stage
SHALL run when the thesis or outline needs a claim about something outside the repository
(literature, history, other solvers' results, or industry use) that is not in the brainstormer's
evidence list, or when the writer or editor returns a "Needs research" list. Repository-native
angles SHALL skip it.

#### Scenario: External claim needs research

- **WHEN** the chosen angle needs a claim outside the repository that the brainstormer did not
  already evidence
- **THEN** the main session runs the researcher before drafting

#### Scenario: Repository-native angle skips research

- **WHEN** the chosen angle is fully supported by repository evidence
- **THEN** the flow goes from the brainstormer to the writer without a research pass

#### Scenario: Writer returns a needs-research list

- **WHEN** the writer cannot support an external claim from the ledger or the repository
- **THEN** it returns the claim in a "Needs research" list and does not draft around it

#### Scenario: One follow-up research pass

- **WHEN** the writer or editor returns a "Needs research" list
- **THEN** the main session runs one follow-up research pass and the draft is revised or the claim
  is cut

### Requirement: The researcher returns a sourced claim ledger

The researcher SHALL return a claim ledger, not prose. The ledger SHALL list claim IDs, the chosen
angle, the claims it depends on, repository evidence with commit SHA and file and line references,
external evidence with URL, publisher, publication date, access date, source type, quote or
paraphrase marker, and confidence, conflicts, gaps, and paywalled sources.

#### Scenario: Complete ledger

- **WHEN** the researcher finishes an external-context pass
- **THEN** every claim has an ID, a support status, and its repository or external evidence

#### Scenario: Source type is recorded

- **WHEN** a source is cited
- **THEN** the ledger records whether it is primary or secondary, when it was published, and when
  it was accessed

#### Scenario: Quote and number rules

- **WHEN** the ledger quotes a source or reports an external number
- **THEN** the quote is copied from fetched content and the number is verbatim with its units and
  context; a derived figure is labelled as computed

#### Scenario: Search snippet is not enough

- **WHEN** the researcher has only a search snippet or model memory for a claim
- **THEN** the confidence is low or the claim is flagged as unsupported, not presented as verified

#### Scenario: Confidence scale

- **WHEN** the researcher assigns confidence
- **THEN** high means a fetched primary source contains the claim, medium means a secondary source
  or a paraphrase, and low means a snippet, an abstract, or a paywalled source only

#### Scenario: Teeline measurement wins

- **WHEN** an external source conflicts with a Teeline measurement on a claim about Teeline
- **THEN** the Teeline measurement is the accepted value and the ledger keeps both sides

#### Scenario: No prose and no new angle

- **WHEN** the researcher returns its result
- **THEN** it contains evidence and source notes, not a blog draft, and it does not propose a
  different post

#### Scenario: Claims may be marked for removal

- **WHEN** a claim is unsupported
- **THEN** the researcher marks it as unsupported or contradicted and may name it as a claim to
  drop, without reframing the angle

### Requirement: The ledger is handed off verbatim and kept with the post

The main session SHALL pass the ledger verbatim to the writer and to the editor. The ledger SHALL
be added to the post's pull request body so the editor can verify external claims in a later
session. The writer and editor SHALL NOT start the researcher themselves.

#### Scenario: Writer receives the ledger verbatim

- **WHEN** the main session hands the angle to the writer
- **THEN** it includes the full ledger, not a summary

#### Scenario: Editor receives the ledger verbatim

- **WHEN** the main session hands the draft to the editor
- **THEN** it includes the full ledger or points to the PR body that holds it

#### Scenario: Later editor pass reads the PR body

- **WHEN** the editor runs after the drafting session
- **THEN** the ledger is available in the post's PR body

#### Scenario: Agents cannot start the researcher

- **WHEN** the writer or editor needs more research
- **THEN** it returns a "Needs research" list to the main session and does not spawn the researcher

### Requirement: The writer stays repository-first and web-free

The writer SHALL use the research brief when one exists and SHALL keep repository evidence
primary. It SHALL NOT use `websearch` or `webfetch`, SHALL NOT make an external claim from model
memory, and SHALL cite every external claim from the ledger. Without a brief, it SHALL proceed
with repository evidence only.

#### Scenario: Brief guides the draft

- **WHEN** a research brief exists
- **THEN** the writer uses its sources and claims and keeps repository evidence primary

#### Scenario: No brief means repository-only

- **WHEN** no research brief exists
- **THEN** the writer works from repository evidence and does not search the web

#### Scenario: External claim needs a ledger entry

- **WHEN** the draft makes an external claim
- **THEN** the claim has a ledger entry and a citation

#### Scenario: No external claim from memory

- **WHEN** the writer remembers an external fact that is not in the ledger
- **THEN** it omits the claim or lists it under "Needs research"

#### Scenario: Confidence is not overstated

- **WHEN** a ledger claim is medium or low confidence, or paywalled
- **THEN** the writer does not state it more firmly than the ledger supports

#### Scenario: Citation format

- **WHEN** the writer cites an external source
- **THEN** it uses an inline link and a References list

#### Scenario: Writer reports unverified external claims

- **WHEN** the writer finishes the draft
- **THEN** it reports each external claim by claim ID as "from the brief, not verified by the
  writer"

### Requirement: The editor verifies external claims

The editor SHALL verify external claims against the ledger and the cited URLs. It MAY use
`webfetch` only for URLs cited in the post or the ledger and SHALL NOT use `websearch`. It SHALL
check that repository evidence stays primary and SHALL NOT edit the post.

#### Scenario: Cited URL is opened

- **WHEN** the editor verifies an external claim
- **THEN** it may open the cited URL with `webfetch`

#### Scenario: External claims report

- **WHEN** the editor reviews the draft
- **THEN** it reports each external claim as supported, stale, unsupported, contradicted, or
  overstated

#### Scenario: Balance check

- **WHEN** the editor reviews the draft
- **THEN** it checks that repository evidence remains primary and external sources support it

#### Scenario: Stale or contradicted claim

- **WHEN** a cited source no longer supports the claim or contradicts it
- **THEN** the editor reports the claim with the source and the required change

#### Scenario: Editor has no web search

- **WHEN** the editor tries to use `websearch`
- **THEN** the configured permission decision is deny

#### Scenario: Editor does not edit

- **WHEN** the editor reports findings
- **THEN** it returns the findings without changing the post

### Requirement: The researcher and editor are read-only

The researcher SHALL have no edit, `npx`, `npm`, `curl`, `wget`, `pip`, skills, or subagents. The
editor SHALL have no edit, `npx`, `npm`, `curl`, `wget`, or `pip`. The shell denies SHALL prevent
fetched web content from becoming a package-runner or download command.

#### Scenario: Researcher production tools are denied

- **WHEN** the researcher attempts an edit, `npx`, `npm`, `curl`, `wget`, `pip`, a skill, or a
  subagent
- **THEN** the configured permission decisions are deny

#### Scenario: Editor download and package tools are denied

- **WHEN** the editor attempts `npx`, `npm`, `curl`, `wget`, or `pip`
- **THEN** the configured permission decisions are deny

#### Scenario: Editor keeps fetch for cited URLs

- **WHEN** the editor uses `webfetch`
- **THEN** the configured permission decision is allow

### Requirement: The researcher does not judge

The researcher SHALL produce evidence and SHALL NOT return a publishability verdict. A per-claim
support status is not a verdict. The editor SHALL make the claim verdict.

#### Scenario: Researcher returns no verdict

- **WHEN** the researcher finishes
- **THEN** its output is the claim ledger, not a publish or reject decision

#### Scenario: Support status is per claim

- **WHEN** the researcher marks a claim unsupported
- **THEN** the status applies to that claim and not to the whole post

#### Scenario: Editor makes the claim verdict

- **WHEN** the editor reviews the ledger and the draft
- **THEN** it reports whether the external claims are supported and what must change
