export function reportCommandError(message: string, exitCode = 1): number {
  console.error(`access-design: ${message}`);
  return exitCode;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
