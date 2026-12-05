export function editionLabel(subject: string): string {
  const match = subject.match(/\b(Daily|Weekly|Monthly|Biweekly)\b/i);
  return match ? `${match[1]} Edition` : "Special Edition";
}
