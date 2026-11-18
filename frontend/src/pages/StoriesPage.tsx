import { Label, Sv, TopBar } from '../components/common';

/**
 * Sagor och sånger kräver texter och inspelningar från modersmålstalare.
 * Sidan visas men innehållet väntar på granskat material.
 */
export function StoriesPage() {
  return (
    <main className="page center">
      <TopBar title={<Label k="stories" />} />
      <div className="hero-letter" aria-hidden="true">📖</div>
      <Sv>Sagor och sånger kommer snart.</Sv>
      <Sv className="muted">Texterna och inspelningarna måste komma från en modersmålstalare innan de läggs in.</Sv>
    </main>
  );
}
