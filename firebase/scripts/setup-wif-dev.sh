#!/usr/bin/env bash
# One-time, idempotent setup of keyless GitHub -> Google Cloud auth for the DEV project only.
# Run in Cloud Shell as a project owner. Creates no service-account keys.
set -euo pipefail
PROJECT=rafiq-dev-techbokra
REPO=TechBokra/rafik2u
REPO_ID=1490347620          # numeric IDs survive renames/transfers and cannot be re-registered
OWNER_ID=227132386
ENVIRONMENT=firebase-dev
POOL=github
PROVIDER=github-oidc
SA_NAME=rafiq-dev-deployer
[[ "$PROJECT" =~ ^rafiq-dev[a-z0-9-]*$ && "$PROJECT" != *prod* ]] || { echo "Refusing $PROJECT"; exit 1; }

gcloud config set project "$PROJECT" >/dev/null
ACTIVE=$(gcloud auth list --filter=status:ACTIVE --format='value(account)')
[ -n "$ACTIVE" ] || gcloud config set account "$(gcloud auth list --format='value(account)' | head -1)"
NUMBER=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
SA="$SA_NAME@$PROJECT.iam.gserviceaccount.com"

gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com \
  cloudresourcemanager.googleapis.com serviceusage.googleapis.com firebase.googleapis.com \
  firebasehosting.googleapis.com firebaserules.googleapis.com firestore.googleapis.com \
  firebaseappdistribution.googleapis.com

gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || \
  gcloud iam service-accounts create "$SA_NAME" --display-name="Rafiq dev deployer (GitHub Actions, keyless)"

# Least privilege, scoped to this dev project only.
for ROLE in roles/firebasehosting.admin roles/firebaserules.admin roles/firebaseappdistro.admin \
            roles/firebase.viewer roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$ROLE" \
    --condition=None --quiet >/dev/null
done

gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 || \
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub Actions"

# Only tokens from this exact repository (by numeric ID), its firebase-dev environment,
# and the two approved branches are accepted.
COND="assertion.repository_id=='$REPO_ID' && assertion.repository_owner_id=='$OWNER_ID' && assertion.repository=='$REPO' && assertion.environment=='$ENVIRONMENT' && (assertion.ref=='refs/heads/feature/foundation-completion' || assertion.ref=='refs/heads/feature/student-journey' || assertion.ref=='refs/heads/main')"
if gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers update-oidc "$PROVIDER" --location=global --workload-identity-pool="$POOL" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_id=assertion.repository_id,attribute.environment=assertion.environment,attribute.ref=assertion.ref" \
    --attribute-condition="$COND" --quiet
else
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --location=global --workload-identity-pool="$POOL" \
    --display-name="GitHub OIDC" --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.repository_id=assertion.repository_id,attribute.environment=assertion.environment,attribute.ref=assertion.ref" \
    --attribute-condition="$COND"
fi

# Bind by immutable repository ID. Environment and branch are enforced by the provider's
# attribute condition above (a token outside firebase-dev or the approved branches is never admitted).
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository_id/$REPO_ID" \
  --quiet >/dev/null
# Remove the earlier exact-subject binding if present (GitHub's sub claim format can differ).
gcloud iam service-accounts remove-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principal://iam.googleapis.com/projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/subject/repo:$REPO:environment:$ENVIRONMENT" \
  --quiet >/dev/null 2>&1 || true
gcloud iam service-accounts get-iam-policy "$SA" --format='value(bindings.members)'

echo "RAFIQ_WIF_PROVIDER=projects/$NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER"
echo "RAFIQ_DEPLOY_SA=$SA"
echo "KEYS=$(gcloud iam service-accounts keys list --iam-account="$SA" --managed-by=user --format='value(name)' | wc -l)"
gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global --workload-identity-pool="$POOL" --format='value(name,state,attributeCondition)'
echo "WIF_SETUP_DONE"
