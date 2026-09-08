# DigiMind Migrations

## Lifecycle

Migrations live in `src/storage/migrations/` and export:

- `id`
- `description`
- `up(database)`
- optional `verify(database)`

Applied migrations are recorded in `digimind_migrations` with `id`, `description`, checksum, and `appliedAt`.

## Dry Run

Migration runners and import services support dry-run behavior where practical. Dry runs report what would happen without writing production data.

Legacy import dry-run reports include:

```json
{
  "entityType": "projects",
  "totalRead": 0,
  "valid": 0,
  "invalid": 0,
  "duplicates": 0,
  "conflicts": 0,
  "wouldInsert": 0,
  "wouldSkip": 0,
  "warnings": [],
  "errors": []
}
```

## Apply

Apply migrations intentionally during storage bootstrap or an explicit maintenance command. Do not run irreversible production data migrations automatically as a side effect of ordinary API requests.

## Verification

Each migration may verify indexes, collection readiness, or transformed data. Verification should use sanitized errors and should not expose secrets.

## Conflict Handling

Legacy CSV import uses repository contracts and never overwrites silently. It preserves DigiMind IDs and timestamps where valid, validates tenant/project scope, detects duplicate source IDs, checks target conflicts, and reports skipped records.

## CSV Import

CSV import flow:

CSV Storage Provider -> Repository Contract -> MongoDB-compatible Target Provider

Use `npm run demo:migration-dry-run` to exercise deterministic dry-run behavior without live MongoDB writes.

## Rollback Philosophy

Downgrades are not implemented by default. A rollback should normally restore a verified database backup. Destructive rollback scripts require separate architecture review, migration planning, and regression tests.
