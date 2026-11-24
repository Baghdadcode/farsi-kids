-- Vem som helst från 13 år kan ha ett konto och lära sig själv (inte bara föräldrar).
-- Kontoinnehavarens egen profil har nivån 'adult'. Barnprofiler kräver fortfarande
-- målsmans samtycke; för en egen profil är guardian_consent_at tidpunkten då
-- kontoinnehavaren själv samtyckte.
ALTER TABLE children DROP CONSTRAINT children_age_band_check;
ALTER TABLE children ADD CONSTRAINT children_age_band_check CHECK (age_band IN ('6-9', '10-15', 'adult'));
