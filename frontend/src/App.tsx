import { Navigate, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { LetterPage, LettersPage } from './pages/LettersPage';
import { WordsPage } from './pages/WordsPage';
import { AccountPage } from './pages/AccountPage';
import { FamilyPage } from './pages/FamilyPage';
import { BuildPage } from './pages/BuildPage';
import { StoriesPage, StoryPage } from './pages/StoriesPage';
import { WardrobePage } from './pages/WardrobePage';
import { PathPage } from './pages/PathPage';
import { RoadPage, StopPage } from './pages/RoadPage';
import { PracticePage } from './pages/PracticePage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/letters" element={<LettersPage />} />
      <Route path="/letters/:id" element={<LetterPage />} />
      <Route path="/words" element={<WordsPage />} />
      <Route path="/build" element={<BuildPage />} />
      <Route path="/stories" element={<StoriesPage />} />
      <Route path="/stories/:id" element={<StoryPage />} />
      <Route path="/wardrobe" element={<WardrobePage />} />
      <Route path="/path" element={<PathPage />} />
      <Route path="/road" element={<RoadPage />} />
      <Route path="/road/:stopId" element={<StopPage />} />
      <Route path="/road/:stopId/lesson/:n" element={<PracticePage />} />
      <Route path="/road/:stopId/test" element={<PracticePage test />} />
      <Route path="/review" element={<PracticePage />} />
      <Route path="/family" element={<FamilyPage />} />
      <Route path="/account" element={<AccountPage />} />
      {/* Gamla adresser (bokmärken, hemskärmen). */}
      <Route path="/parent" element={<Navigate to="/account" replace />} />
      <Route path="*" element={<HomePage />} />
    </Routes>
  );
}
