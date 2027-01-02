# Security review — self-enrollment prototype

Retained from Studio. This Launch candidate makes no changes to Firestore rules or Firebase backend admission logic. Legacy optional profile and tracker fields remain compatible and are validated by the client inside the user’s existing UID-scoped tracker.

## Design
- Only signed-in, email-verified Google identities are eligible. The owner identity uses the already configured email and verified Google provider.
- A member may create just their own canonical-email access document, with only the exact allowed fields, a server timestamp, and approved=true. Existing records cannot be changed or deleted by members. Owner-only create/update can grant, revoke or restore access. The initial client transaction checks for an existing record rather than overwriting a revocation.
- Private tracker metadata, chunks and pictures are UID scoped and require an active access record (except the owner's own tracker). The owner dashboard is restricted to access records; it cannot read other users' private tracker data through client rules.
- All tracker writes have field/type/size validation; metadata revisions advance exactly one. Photos are immutable after creation. Rules default to deny.

## Static audit and local testing
```json
{
  "score": 4,
  "summary": "Prototype rules restrict admission, prevent member permission escalation and isolate access by UID. The local Firestore emulator tests passed; deployed integration verification and a review are needed before broad launch.",
  "findings": [
    {
      "check": "Storage abuse",
      "severity": "minor",
      "issue": "Public enrollment increases legitimate and malicious usage. Each photo and tracker chunk is size-limited, but an authenticated member could create many photo documents within their own UID.",
      "recommendation": "Add automated per-account storage quotas/cleanup, App Check and operational usage monitoring before public promotion."
    },
    {
      "check": "Type and content safety",
      "severity": "minor",
      "issue": "Tracker chunks store serialized JSON; rules check string size and permitted chunk IDs but do not parse JSON. A member could corrupt their own tracker. The client validates the full state on read and write.",
      "recommendation": "For a larger production service, migrate to field-level documents and validate them in rules or trusted server handlers."
    },
    {
      "check": "Privacy operations",
      "severity": "minor",
      "issue": "Project administrators can access backend data under IAM; user-account deletion and full cloud data deletion are not yet automated.",
      "recommendation": "Document administrator roles, retention and deletion requests, build account deletion and publish a clear privacy policy."
    }
  ]
}
```

The rules are a prototype and require review and current production verification before broadly sharing Bloom. This launch candidate retains the earlier tested rules without modifications. The local emulator tests passed for verified Google self-enrollment, owner-only updates, revocation and restoration, cross-account data access denial, schema constraints, and denied unauthorized enrollment. Do not replace them with public read/write rules. 
