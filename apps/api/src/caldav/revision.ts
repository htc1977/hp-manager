export type Revision = {
  etag: string | null;
  sequence: number | null;
  lastModified: Date | null;
};

/** True, wenn etag oder ersatzweise SEQUENCE bzw. Last-Modified abweichen. */
export function revisionDiffers(local: Revision, remote: Revision): boolean {
  const localEtag = etagKey(local.etag);
  const remoteEtag = etagKey(remote.etag);
  if (localEtag && remoteEtag) return localEtag !== remoteEtag;
  const sequenceDiffers = remote.sequence !== null && remote.sequence !== local.sequence;
  const modifiedDiffers =
    local.lastModified !== null && remote.lastModified !== null
      ? Math.abs(local.lastModified.getTime() - remote.lastModified.getTime()) > 1000
      : false;
  if (remote.sequence !== null || (local.lastModified !== null && remote.lastModified !== null)) {
    return sequenceDiffers || modifiedDiffers;
  }
  return true;
}

export function etagKey(etag: string | null): string | null {
  if (!etag) return null;
  const stripped = etag.trim().replace(/^W\//i, '').replace(/^"/, '').replace(/"$/, '');
  return stripped.length > 0 ? stripped : null;
}
