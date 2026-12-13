const detailLimit = 48 * 1024;
const secretPattern = /\b(?:sk-(?:proj-)?[A-Za-z0-9_-]{16,}|sb_(?:secret|publishable)_[A-Za-z0-9_-]{12,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b|[?&](?:token|api[_-]?key|signature|password|credential|authorization)=|https?:\/\/[^\s/]+@/i;

export function diagnosticRetentionPolicy(raw, now = Date.now()) {
  if (!raw) return null;
  if (Buffer.byteLength(raw) > 6000) throw Error('Diagnostic retention policy is too large');
  const policy = JSON.parse(raw);
  const expiresAt = Date.parse(policy?.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt - now > 7 * 86400000 ||
      typeof policy.review !== 'string' || !policy.review.trim() || policy.review.length > 200 ||
      !Array.isArray(policy.urls) || !policy.urls.length || policy.urls.length > 12 ||
      !policy.urls.every(value => {
        if (typeof value !== 'string' || value.length > 400) return false;
        const url = new URL(value);
        return url.protocol === 'https:' && !url.username && !url.password && !url.hash && !url.search && url.href === value;
      })) throw Error('Expected exact reviewed HTTPS URLs and a current private retention window');
  return { review: policy.review, expiresAt, urls: new Set(policy.urls) };
}

export function createPrivateDiagnosticCapture(policy) {
  const attempts = [];
  let bytes = 0;
  let omitted = 0;
  let withheld = 0;
  let sequence = 0;

  function retain(record) {
    const payload = JSON.stringify(record);
    const size = Buffer.byteLength(payload);
    if (secretPattern.test(payload)) {
      withheld++;
      return;
    }
    if (bytes + size > detailLimit) {
      omitted++;
      return;
    }
    attempts.push(JSON.parse(payload));
    bytes += size;
  }

  return {
    submission({ documents, submitted, validated, proposed, reviewed }) {
      if (!policy || Date.now() >= policy.expiresAt) return;
      // A proposal can quote one collected page and point its citation at another.
      // Require explicit retention review for every page supplied to the model.
      if (!documents.length || documents.some(document => !policy.urls.has(document.url))) {
        withheld += submitted.length;
        return;
      }
      const attempt = ++sequence;
      const rejected = new Map(reviewed.rejected.map(reason => [reason.index, reason]));
      const cited = new Map(reviewed.citations.map(citation => [citation.index, citation]));
      for (const [index, proposal] of proposed.entries()) {
        const document = documents.find(candidate => candidate.url === proposal?.url);
        const blockIds = Array.isArray(proposal?.blockIds) ? new Set(proposal.blockIds) : new Set();
        const blocks = document?.blocks.filter((block, position, all) =>
          blockIds.has(block.id) || blockIds.has(all[position - 1]?.id) || blockIds.has(all[position + 1]?.id)) ?? [];
        retain({ attempt, index, carriedFromEarlierSubmission: !validated.has(proposal), proposal,
          rejection: rejected.get(index) ?? null, validated: cited.has(index), blocks });
      }
      // Exact raw proposals dropped before validation, for example repeated accepted rows.
      for (const proposal of submitted.filter(candidate => !validated.has(candidate))) {
        retain({ attempt, proposal, skippedBeforeValidation: true });
      }
    },
    result() {
      if (!policy || Date.now() >= policy.expiresAt) return undefined;
      return { version: 1, review: policy.review, expiresAt: new Date(policy.expiresAt).toISOString(),
        attempts, omitted, withheld };
    },
  };
}
