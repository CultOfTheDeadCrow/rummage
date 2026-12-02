// A native build has no clipboard module yet (native builds come later and adding one is a
// dependency to ask about first), so copying says so and the card shows its copy-by-hand line.
export async function copyText(_text: string): Promise<void> {
  throw new Error('Copying is not available in this build yet');
}
