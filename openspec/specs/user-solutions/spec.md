# user-solutions Specification

## Purpose

Lets signed-in visitors publish a validated TSPLIB tour for a problem page, with optional spam-screened solver notes, and compare its quality against Teeline's separate published benchmark results and other user solutions.

## Requirements

### Requirement: Problem pages separate user solutions from published results

Every problem page SHALL show a User solutions section distinct from the Published results section. User uploads SHALL NOT appear in the official leaderboard, chart, rank, or benchmark artifacts, and official benchmark rows SHALL NOT appear as user uploads.

#### Scenario: Both sections appear on a problem page

- **GIVEN** a problem page has published benchmark results and user uploads
- **WHEN** the page renders
- **THEN** Published results and User solutions appear as separate sections with separate tables and separate ranking scopes

#### Scenario: Official results remain unchanged by uploads

- **GIVEN** a problem page with published benchmark results
- **WHEN** a user uploads or deletes a solution
- **THEN** the Published results table, chart, ranks, and data source are unchanged

### Requirement: Signed-in users upload tours

Only an authenticated account that is not banned SHALL be able to upload a tour. Anonymous visitors SHALL be able to view user solutions and SHALL be shown a passkey sign-in prompt in place of the upload form.

#### Scenario: Anonymous visitor views and cannot upload

- **GIVEN** a visitor without a session
- **WHEN** the visitor views a problem page
- **THEN** the visitor sees user solutions and a sign-in prompt, and no upload control is active

#### Scenario: Signed-in user uploads

- **GIVEN** a signed-in, unbanned user on a problem page
- **WHEN** the user submits a valid tour file
- **THEN** the upload succeeds and appears in the public user solutions list

#### Scenario: Banned account is rejected

- **GIVEN** a banned account with a valid session cookie
- **WHEN** the account attempts to upload a tour
- **THEN** the upload is rejected and no solution is stored

### Requirement: Uploaded tours are validated and costed with Teeline semantics

An upload SHALL be a TSPLIB `.tour` file for the page's problem, listing each of the problem's 1-based city IDs exactly once. The system SHALL reject malformed, empty, oversized, duplicate, missing, or unknown-city tours with a clear error, and SHALL compute tour cost and gap using Teeline's TSPLIB parsing and distance semantics.

#### Scenario: Valid tour is accepted with exact cost

- **GIVEN** a signed-in user and a valid permutation tour for the problem
- **WHEN** the user uploads the tour
- **THEN** the system stores it with the same tour cost Teeline computes for that tour and instance

#### Scenario: Invalid permutation is rejected

- **GIVEN** a tour with a repeated city or a missing city
- **WHEN** the user uploads it
- **THEN** the upload is rejected with a validation error and no entry is stored

#### Scenario: Unknown city or wrong format is rejected

- **GIVEN** a tour referencing a city outside the problem dimension or text that is not a valid tour file
- **WHEN** the user uploads it
- **THEN** the upload is rejected with a validation error and no entry is stored

#### Scenario: Unsupported problem is rejected

- **GIVEN** an upload naming a problem that has no page
- **WHEN** the upload is submitted
- **THEN** it is rejected and no entry is stored

#### Scenario: Empty or oversized tour file is rejected

- **GIVEN** a tour file that is empty or larger than 1 MiB
- **WHEN** the upload is submitted
- **THEN** it is rejected with a clear error and no entry is stored

### Requirement: Upload control checks a tour file before sending

The problem page upload control SHALL reject a non-`.tour` selection, an empty file, or a file larger than 1 MiB before sending it, showing an inline error and keeping the submit disabled. The server SHALL repeat the checks so the browser check is never the authority.

#### Scenario: Wrong file type selected

- **GIVEN** a signed-in user on a problem page
- **WHEN** the user selects a file whose name does not end in `.tour`
- **THEN** the page shows a validation error and sends no upload request

#### Scenario: Oversized tour file selected

- **GIVEN** a signed-in user on a problem page
- **WHEN** the user selects a file larger than 1 MiB
- **THEN** the page shows a validation error and sends no upload request

#### Scenario: Valid tour file selected

- **GIVEN** a signed-in user on a problem page
- **WHEN** the user selects a non-empty `.tour` file within the size limit
- **THEN** the page enables submission and sends the file text for server validation

### Requirement: Optional solver description accompanies an upload

An upload SHALL accept an optional plain-text description for comments about the solver, up to 500 Unicode code points. Surrounding whitespace SHALL be trimmed, empty text SHALL be stored as absent, over-limit or control or invisible/bidi text SHALL be rejected, and descriptions SHALL render as text rather than HTML.

#### Scenario: Description is stored and displayed

- **GIVEN** a signed-in user uploading a valid tour
- **WHEN** the user includes a description such as the solver name and settings
- **THEN** the description is shown with that upload in the user solutions list

#### Scenario: Upload without description

- **GIVEN** a signed-in user uploading a valid tour
- **WHEN** the description is omitted or blank
- **THEN** the upload succeeds and no description is shown

#### Scenario: Over-limit or markup description

- **GIVEN** a description longer than 500 code points or containing HTML-like text
- **WHEN** the user uploads
- **THEN** an over-limit description is rejected, and accepted markup is displayed as literal text

#### Scenario: Control characters in description

- **GIVEN** a description containing NUL or another disallowed control character
- **WHEN** the user uploads
- **THEN** the description is rejected with a validation error and no entry is stored

### Requirement: Solver descriptions are screened for spam

Before storing a non-empty description, the system SHALL classify it for spam using Cloudflare Workers AI Clef and reject descriptions classified as spam without storing the upload. Legitimate solver notes SHALL pass, and if the spam check cannot be completed the upload SHALL fail with a service error and store nothing. Empty descriptions SHALL not require a spam check.

#### Scenario: Legitimate solver description passes

- **GIVEN** a signed-in user uploading a valid tour with a genuine solver description
- **WHEN** the spam check classifies it as not spam
- **THEN** the upload is stored with the description shown in the user solutions list

#### Scenario: Spam description is rejected

- **GIVEN** a signed-in user uploading a valid tour with a promotional or unrelated spam description
- **WHEN** the spam check classifies it as spam
- **THEN** the upload is rejected with a clear error and no entry is stored

#### Scenario: Spam check unavailable

- **GIVEN** a signed-in user uploading a valid tour with a non-empty description
- **WHEN** the spam check fails or returns an unusable result
- **THEN** the upload fails with a service error and no entry is stored

#### Scenario: Upload without description skips spam check

- **GIVEN** a signed-in user uploading a valid tour without a description
- **WHEN** the spam check is unavailable
- **THEN** the upload still succeeds

### Requirement: Public user solutions list is ranked among uploads

The public list SHALL show each upload's uploader display nickname, tour cost, gap from the published optimum when one exists, optional solver description, and upload date. Accounts without a stored display name SHALL receive a generated funny nickname instead of `Anonymous`. Uploads SHALL be sorted by tour cost ascending with a deterministic tie-breaker, and SHALL NOT expose account IDs or other account identifiers.

#### Scenario: Missing display name shows a generated nickname

- **GIVEN** an upload whose account has no stored display name
- **WHEN** the public list loads
- **THEN** the uploader is shown as a stable generated funny nickname and no account ID appears in the response or page

#### Scenario: New account gets a nickname

- **GIVEN** a visitor registers a new passkey account without choosing a name
- **WHEN** registration completes
- **THEN** the account receives and stores a generated funny nickname and the user sees it as their display name

#### Scenario: Instance without known optimum

- **GIVEN** a problem with no published optimum and a valid upload
- **WHEN** the user solutions list renders
- **THEN** the upload shows its tour cost and no gap value

#### Scenario: Uploads are ordered by quality only within the user list

- **GIVEN** several user uploads with different tour costs
- **WHEN** the user solutions list renders
- **THEN** uploads appear in ascending tour cost order with ties resolved deterministically

### Requirement: User uploads compare against official benchmark rows

Each upload SHALL show a quality comparison with the published benchmark rows for the same problem: how many ranked published solver configurations it beats or ties, and its difference from the best published median tour cost. The comparison SHALL be derived for display only and SHALL NOT change the official ranking. If no published shard is available, user uploads SHALL still display with the comparison marked unavailable.

#### Scenario: Upload compared with published rows

- **GIVEN** a published problem shard with ranked rows and a user upload
- **WHEN** the user solutions section renders
- **THEN** the upload shows how many ranked published configurations it beats or ties and its difference from the best published median tour cost

#### Scenario: No published shard available

- **GIVEN** a problem page with user uploads but no retrievable published shard
- **WHEN** the section renders
- **THEN** the uploads remain visible and the comparison is marked unavailable

#### Scenario: Upload matches the published optimum

- **GIVEN** a user upload whose tour cost matches the problem's published optimum
- **WHEN** the user solutions section renders
- **THEN** the gap cell says `Optimal` and the comparison line identifies it as an optimal solution while still showing the published-row comparison

### Requirement: Solver descriptions toggle beneath their table row

The user solutions table SHALL keep each solver description out of the main row and SHALL provide a per-row toggle that shows or hides a description row directly beneath that row. The toggle SHALL expose its expanded state and omit the description row when no description exists.

#### Scenario: Description is hidden until toggled

- **GIVEN** a user upload with a solver description
- **WHEN** the user solutions table renders
- **THEN** the main row shows a toggle with the description row hidden

#### Scenario: Description row opens and closes

- **GIVEN** a user upload with a solver description
- **WHEN** the user activates the toggle twice
- **THEN** the description row appears directly under the main row with the plain-text description, then disappears

### Requirement: Users can change their display name from a profile page

The system SHALL provide a profile page where a signed-in account can view and change its display name, with server validation for a single-line name of 1 to 64 Unicode code points. The signed-in name and the uploader name on the account's own uploads SHALL link to the profile page; other users' uploader names SHALL remain plain text.

#### Scenario: Owner opens profile from uploader name

- **GIVEN** a signed-in user viewing their own upload
- **WHEN** the user clicks their uploader name
- **THEN** the profile page opens with their current display name editable

#### Scenario: User saves a new display name

- **GIVEN** a signed-in user on the profile page
- **WHEN** the user saves a valid new display name
- **THEN** the profile and future listings show the new name

#### Scenario: Invalid display name is rejected

- **GIVEN** a signed-in user on the profile page
- **WHEN** the user submits an empty, over-limit, single-line-breaking, or invisible/bidi name
- **THEN** the server rejects it with a clear error and the stored name stays unchanged

### Requirement: Signed-in users manage all uploads from an uploads page

The system SHALL provide an `/uploads/` page linked from the topbar user menu where a signed-in user sees all of their own uploads, newest first, with the problem link, tour cost, description, upload date, published or hidden status, and a delete button for each. Deletion SHALL reuse owner-scoped removal, update the list, and anonymous visitors SHALL see a passkey sign-in prompt instead of uploads.

#### Scenario: Uploads page lists only own uploads

- **GIVEN** a signed-in user with uploads on several problems and another user's upload exists
- **WHEN** the uploads page loads
- **THEN** only the signed-in user's uploads appear, newest first, with links to their problem pages and hidden status where applicable

#### Scenario: Delete from uploads page

- **GIVEN** a signed-in user viewing the uploads page
- **WHEN** the user confirms deleting one upload
- **THEN** the upload is removed from the list and public problem listing

#### Scenario: Uploads page anonymous state

- **GIVEN** no active session
- **WHEN** the uploads page loads
- **THEN** the page offers passkey sign-in and create-passkey controls instead of any uploads

### Requirement: Topbar reflects the active session

The site topbar SHALL show only a `Log in` button when no session is active, and SHALL show a user menu with the signed-in display name and Profile, Uploads, API keys, and Sign out entries when a session is active. The menu SHALL be keyboard operable, close on Escape or outside click, and update after passkey sign-in, sign-out, or a display-name change.

#### Scenario: Anonymous topbar

- **GIVEN** no active session
- **WHEN** any public page loads
- **THEN** the topbar shows a `Log in` button and no user menu

#### Scenario: Signed-in topbar menu

- **GIVEN** an active session with a display name
- **WHEN** the page loads and the user opens the topbar menu
- **THEN** the menu shows the display name trigger plus Profile, API keys, and Sign out, closes on Escape or outside click, and returns to the `Log in` button after sign-out

### Requirement: Upload owner and operators can remove solutions

The uploader SHALL be able to delete their own upload, which SHALL disappear from the public list immediately. Another user SHALL NOT be able to delete it. An operator SHALL be able to hide any upload immediately without deleting the account, and uploads by banned accounts or hidden uploads SHALL be omitted from the public list.

#### Scenario: Owner deletes upload

- **GIVEN** a signed-in user who owns an upload
- **WHEN** the user deletes it
- **THEN** the upload is removed from the public list and ranking

#### Scenario: Non-owner cannot delete

- **GIVEN** a signed-in user who does not own an upload
- **WHEN** the user attempts to delete it
- **THEN** the attempt fails and the upload remains visible

#### Scenario: Operator hides upload

- **GIVEN** an operator marks an upload as hidden
- **WHEN** the public list is next requested
- **THEN** that upload is omitted while the user account and its other uploads remain

#### Scenario: Owner cannot delete a hidden upload

- **GIVEN** an operator has hidden an upload owned by the signed-in user
- **WHEN** the owner tries to delete it
- **THEN** the deletion is refused and the hidden row stays for moderator audit

### Requirement: User uploads stay separate from benchmark publication

User uploads SHALL be stored separately from the published benchmark shards and index. Publishing, republishing, or removing benchmark data SHALL NOT create, modify, or remove user uploads, and uploading or removing a user solution SHALL NOT modify benchmark artifacts.

#### Scenario: Benchmark republish leaves uploads intact

- **GIVEN** a problem has both a published benchmark shard and user uploads
- **WHEN** the benchmark shard is republished or removed
- **THEN** the user uploads remain listed with their stored costs and descriptions

#### Scenario: Upload and delete leave benchmark data intact

- **GIVEN** a published benchmark shard and index
- **WHEN** a user uploads or deletes a solution
- **THEN** the published shard and index remain unchanged

### Requirement: Validation failures and abuse are handled safely

If authoritative tour validation is unavailable, the upload SHALL fail with a clear service error and SHALL NOT store a partial entry. Uploads and deletions SHALL be rate limited per client IP and uploads per account, duplicate canonical tours by the same account for the same problem SHALL be rejected, and rate-limited or duplicate requests SHALL fail without storing or changing data.

#### Scenario: Duplicate upload rejected

- **GIVEN** a signed-in user already uploaded a tour for a problem
- **WHEN** the same user uploads the same canonical tour for the same problem again
- **THEN** the request is rejected as a duplicate and only one row remains

#### Scenario: Per-user upload rate limit exceeded

- **GIVEN** a signed-in account exceeds its per-user upload limit
- **WHEN** the account submits another upload
- **THEN** the request is rejected as rate limited and no solution is stored

#### Scenario: Validation service unavailable

- **GIVEN** a signed-in user submits a tour while tour validation is unreachable
- **WHEN** the upload is processed
- **THEN** the user receives a service error and no solution is stored

#### Scenario: Upload rate limit exceeded

- **GIVEN** a client exceeds the upload request limit
- **WHEN** the client submits another upload
- **THEN** the request is rejected as rate limited and no solution is stored
