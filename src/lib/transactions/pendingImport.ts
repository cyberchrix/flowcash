let pending: File | null = null;

export function stageImport(file: File) {
  pending = file;
}

export function takePendingImport() {
  const file = pending;
  pending = null;
  return file;
}
