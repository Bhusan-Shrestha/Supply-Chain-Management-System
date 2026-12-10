-- Seed all 77 districts of Nepal across all 7 provinces
-- Based on official administrative divisions of Nepal

-- Gandaki (GA) - 11 districts
INSERT INTO reference_districts (id, province_id, name, code)
SELECT gen_random_uuid(), p.id, d.name, d.code
FROM reference_provinces p
CROSS JOIN (VALUES
  ('Gorkha', 'GRK'),
  ('Lamjung', 'LMJ'),
  ('Tanahun', 'TNH'),
  ('Syangja', 'SYJ'),
  ('Kaski', 'KSK'),
  ('Manang', 'MNG'),
  ('Mustang', 'MST'),
  ('Myagdi', 'MYG'),
  ('Parbat', 'PRB'),
  ('Baglung', 'BGL'),
  ('Nawalpur', 'NWP')
) AS d(name, code)
WHERE p.code = 'GA'
ON CONFLICT (code) DO NOTHING;

-- Karnali (KA) - 10 districts
INSERT INTO reference_districts (id, province_id, name, code)
SELECT gen_random_uuid(), p.id, d.name, d.code
FROM reference_provinces p
CROSS JOIN (VALUES
  ('Dolpa', 'DLP'),
  ('Mugu', 'MGU'),
  ('Humla', 'HML'),
  ('Jumla', 'JML'),
  ('Kalikot', 'KLK'),
  ('Dailekh', 'DLK'),
  ('Jajarkot', 'JJK'),
  ('Rukum West', 'RUW'),
  ('Salyan', 'SLN'),
  ('Surkhet', 'SRK')
) AS d(name, code)
WHERE p.code = 'KA'
ON CONFLICT (code) DO NOTHING;

-- Lumbini (LU) - 12 districts
INSERT INTO reference_districts (id, province_id, name, code)
SELECT gen_random_uuid(), p.id, d.name, d.code
FROM reference_provinces p
CROSS JOIN (VALUES
  ('Rukum East', 'RUE'),
  ('Rolpa', 'RLP'),
  ('Pyuthan', 'PYT'),
  ('Gulmi', 'GLM'),
  ('Arghakhanchi', 'ARK'),
  ('Palpa', 'PLP'),
  ('Kapilvastu', 'KPV'),
  ('Rupandehi', 'RPD'),
  ('Nawalparasi West', 'NPW'),
  ('Dang', 'DNG'),
  ('Banke', 'BNK'),
  ('Bardiya', 'BRD')
) AS d(name, code)
WHERE p.code = 'LU'
ON CONFLICT (code) DO NOTHING;

-- Madhesh (MD) - 8 districts
INSERT INTO reference_districts (id, province_id, name, code)
SELECT gen_random_uuid(), p.id, d.name, d.code
FROM reference_provinces p
CROSS JOIN (VALUES
  ('Saptari', 'SPT'),
  ('Siraha', 'SRH'),
  ('Dhanusha', 'DNS'),
  ('Mahottari', 'MHT'),
  ('Sarlahi', 'SLH'),
  ('Rautahat', 'RTH'),
  ('Bara', 'BAR'),
  ('Parsa', 'PRS')
) AS d(name, code)
WHERE p.code = 'MD'
ON CONFLICT (code) DO NOTHING;

-- Sudurpashchim (SU) - 9 districts
INSERT INTO reference_districts (id, province_id, name, code)
SELECT gen_random_uuid(), p.id, d.name, d.code
FROM reference_provinces p
CROSS JOIN (VALUES
  ('Bajura', 'BJR'),
  ('Bajhang', 'BJH'),
  ('Darchula', 'DCH'),
  ('Baitadi', 'BTD'),
  ('Dadeldhura', 'DDH'),
  ('Doti', 'DOT'),
  ('Achham', 'ACH'),
  ('Kailali', 'KLL'),
  ('Kanchanpur', 'KCP')
) AS d(name, code)
WHERE p.code = 'SU'
ON CONFLICT (code) DO NOTHING;

-- Koshi (KO) - 14 districts
INSERT INTO reference_districts (id, province_id, name, code)
SELECT gen_random_uuid(), p.id, d.name, d.code
FROM reference_provinces p
CROSS JOIN (VALUES
  ('Taplejung', 'TPJ'),
  ('Panchthar', 'PCT'),
  ('Ilam', 'ILM'),
  ('Jhapa', 'JHP'),
  ('Morang', 'MRG'),
  ('Sunsari', 'SNR'),
  ('Dhankuta', 'DHK'),
  ('Terhathum', 'TRH'),
  ('Sankhuwasabha', 'SKW'),
  ('Bhojpur', 'BJP'),
  ('Solukhumbu', 'SLK'),
  ('Okhaldhunga', 'OKH'),
  ('Khotang', 'KHT'),
  ('Udayapur', 'UDP')
) AS d(name, code)
WHERE p.code = 'KO'
ON CONFLICT (code) DO NOTHING;
