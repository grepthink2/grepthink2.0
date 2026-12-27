/**
 * Goes to a landing section at once, as a link on any page does. The page never glides there: that would be the
 * page scrolling by itself, through every scene on the way.
 */
export function scrollToSection(id: string): boolean {
  const target = document.getElementById(id);
  if (!target) return false;
  target.scrollIntoView({ block: 'start' });
  return true;
}
