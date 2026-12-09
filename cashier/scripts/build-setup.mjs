// بيجمّع schema.sql + seed.sql في ملف واحد: supabase/setup.sql (تلصقه مرة واحدة في Supabase → SQL Editor)
import { readFileSync, writeFileSync } from 'node:fs';
const schema = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
const seed = readFileSync(new URL('../supabase/seed.sql', import.meta.url), 'utf8');
const out = `-- ======================================================================
--  BFB — إعداد قاعدة البيانات كاملة (الجداول + الصلاحيات + البوكسات والخامات)
--  الصقه كله في Supabase → SQL Editor واضغط Run مرة واحدة.
--  بعده، قبل أي دخول، شغّل السطر ده بإيميلك (عشان تبقى المالك):
--    insert into staff_invites (email, role, full_name) values ('your@email.com', 'owner', 'اسمك');
-- ======================================================================

${schema}

-- ====================== بيانات البداية (seed) ======================
${seed}
`;
writeFileSync(new URL('../supabase/setup.sql', import.meta.url), out);
console.log('supabase/setup.sql', Math.round(out.length / 1024) + ' KB');
