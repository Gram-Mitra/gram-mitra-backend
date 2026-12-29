-- ==============================================================================
-- Gram Mitra / Rural Connect - Supabase PostgreSQL Database Schema
-- ==============================================================================

-- Enable UUID extension (standard in Supabase)
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ------------------------------------------------------------------------------
-- 1. PROFILES (Unified User Model linked to Supabase Auth)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT,
  phone TEXT,
  email TEXT,
  age INTEGER,
  state TEXT,
  district TEXT,
  village TEXT,
  profile_image_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 2. HOSPITALS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hospitals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('human', 'animal')),
  address TEXT,
  state TEXT,
  district TEXT,
  village TEXT,
  latitude DECIMAL,
  longitude DECIMAL,
  phone TEXT,
  email TEXT,
  is_emergency BOOLEAN DEFAULT false,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 3. HOSPITAL SERVICES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS hospital_services (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hospital_id UUID REFERENCES hospitals(id) ON DELETE CASCADE,
  service_name TEXT NOT NULL,
  description TEXT,
  available BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 4. VILLAGE PROBLEMS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS village_problems (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reported_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  category TEXT CHECK (category IN ('water', 'road', 'electricity', 'agriculture', 'healthcare', 'sanitation', 'animal', 'other')),
  image_url TEXT,
  latitude DECIMAL,
  longitude DECIMAL,
  village TEXT,
  district TEXT,
  status TEXT DEFAULT 'reported' CHECK (status IN ('reported', 'under_review', 'in_progress', 'resolved', 'rejected')),
  priority TEXT DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assigned_to UUID REFERENCES profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- ------------------------------------------------------------------------------
-- 5. PROBLEM UPDATES
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS problem_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  problem_id UUID REFERENCES village_problems(id) ON DELETE CASCADE,
  updated_by UUID REFERENCES profiles(id) ON DELETE SET NULL,
  status TEXT,
  comment TEXT,
  image_url TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 6. PRODUCTS (Marketplace)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  price DECIMAL NOT NULL,
  unit TEXT,
  quantity DECIMAL NOT NULL,
  image_url TEXT,
  location TEXT,
  state TEXT,
  district TEXT,
  is_available BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 7. NGOS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ngos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  category TEXT,
  phone TEXT,
  email TEXT,
  website TEXT,
  address TEXT,
  state TEXT,
  district TEXT,
  village TEXT,
  latitude DECIMAL,
  longitude DECIMAL,
  services TEXT,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 8. MYTHS vs FACTS
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS myths (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  myth TEXT NOT NULL,
  fact TEXT NOT NULL,
  explanation TEXT,
  category TEXT,
  language TEXT DEFAULT 'en',
  image_url TEXT,
  source TEXT,
  is_verified BOOLEAN DEFAULT false,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ------------------------------------------------------------------------------
-- 9. ORDERS (Marketplace Transactions)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID REFERENCES products(id) ON DELETE SET NULL,
  buyer_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  seller_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  buyer_name TEXT NOT NULL,
  buyer_phone TEXT NOT NULL,
  quantity DECIMAL NOT NULL,
  unit_price DECIMAL NOT NULL,
  total_price DECIMAL NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled')),
  delivery_address TEXT NOT NULL,
  delivery_village TEXT,
  delivery_district TEXT,
  delivery_state TEXT,
  payment_method TEXT DEFAULT 'cod' CHECK (payment_method IN ('cod', 'cash_on_delivery', 'upi', 'bank_transfer', 'online')),
  payment_status TEXT DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid', 'refunded')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- ==============================================================================
-- INDEXES for Optimized Query Performance
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_phone ON profiles(phone);
CREATE INDEX IF NOT EXISTS idx_hospitals_type_district ON hospitals(type, district);
CREATE INDEX IF NOT EXISTS idx_hospitals_is_active ON hospitals(is_active);
CREATE INDEX IF NOT EXISTS idx_hospital_services_hospital_id ON hospital_services(hospital_id);
CREATE INDEX IF NOT EXISTS idx_village_problems_reported_by ON village_problems(reported_by);
CREATE INDEX IF NOT EXISTS idx_village_problems_district_status ON village_problems(district, status);
CREATE INDEX IF NOT EXISTS idx_village_problems_category ON village_problems(category);
CREATE INDEX IF NOT EXISTS idx_problem_updates_problem_id ON problem_updates(problem_id);
CREATE INDEX IF NOT EXISTS idx_products_seller_id ON products(seller_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category);
CREATE INDEX IF NOT EXISTS idx_products_district ON products(district);
CREATE INDEX IF NOT EXISTS idx_orders_buyer_id ON orders(buyer_id);
CREATE INDEX IF NOT EXISTS idx_orders_seller_id ON orders(seller_id);
CREATE INDEX IF NOT EXISTS idx_orders_product_id ON orders(product_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_ngos_district_category ON ngos(district, category);
CREATE INDEX IF NOT EXISTS idx_myths_category_language ON myths(category, language);

-- ==============================================================================
-- AUTOMATIC updated_at TRIGGER FUNCTION
-- ==============================================================================
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$ BEGIN
  CREATE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_hospitals_updated_at BEFORE UPDATE ON hospitals FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_village_problems_updated_at BEFORE UPDATE ON village_problems FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_products_updated_at BEFORE UPDATE ON products FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_orders_updated_at BEFORE UPDATE ON orders FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_ngos_updated_at BEFORE UPDATE ON ngos FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_myths_updated_at BEFORE UPDATE ON myths FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ==========================================
-- Farmer Crops / Dynamic Plant Registration
-- ==========================================
CREATE TABLE IF NOT EXISTS public.farmer_crops (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  crop_name TEXT NOT NULL,
  scientific_name TEXT NOT NULL,
  botanical_source TEXT NOT NULL DEFAULT 'trefle',
  botanical_external_id TEXT,
  variety TEXT,
  sowing_date DATE,
  growing_method TEXT CHECK (growing_method IN ('Pot', 'Grow Bag', 'Container')),
  location_type TEXT CHECK (location_type IN ('Indoor', 'Balcony', 'Outdoor')),
  sunlight_exposure TEXT,
  watering_frequency TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_farmer_crops_user_id ON public.farmer_crops(user_id);

ALTER TABLE public.farmer_crops ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own registered plants" ON public.farmer_crops;
CREATE POLICY "Users can view their own registered plants"
  ON public.farmer_crops FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own registered plants" ON public.farmer_crops;
CREATE POLICY "Users can insert their own registered plants"
  ON public.farmer_crops FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own registered plants" ON public.farmer_crops;
CREATE POLICY "Users can update their own registered plants"
  ON public.farmer_crops FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own registered plants" ON public.farmer_crops;
CREATE POLICY "Users can delete their own registered plants"
  ON public.farmer_crops FOR DELETE
  USING (auth.uid() = user_id);



-- ==========================================
-- Crop Lifecycle Templates (Verified Agronomic Data)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.crop_lifecycle_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crop_name TEXT NOT NULL,
  scientific_name TEXT,
  variety TEXT,
  growth_stage TEXT NOT NULL,
  stage_order INT NOT NULL,
  start_day INT NOT NULL,
  end_day INT NOT NULL,
  expected_development TEXT NOT NULL,
  monitoring_instructions TEXT NOT NULL,
  recommended_activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_reference TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crop_lifecycle_crop_name ON public.crop_lifecycle_templates(LOWER(crop_name));

-- Seed verified Coriander (Coriandrum sativum) leafy crop lifecycle (ICAR / TNAU Agritech Portal)
INSERT INTO public.crop_lifecycle_templates (
  crop_name, scientific_name, variety, growth_stage, stage_order, start_day, end_day,
  expected_development, monitoring_instructions, recommended_activities, source_reference
)
SELECT * FROM (VALUES
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Germination', 1, 1, 7,
    'Seeds imbibe moisture and radicle emerges; initial sprout emergence begins toward day 7.',
    'Check topsoil moisture daily; avoid waterlogging or crusting over seeds.',
    '["Light misting or gentle watering to keep top 2 cm moist", "Ensure partial shade if temperatures exceed 32°C", "Check for soil crusting after watering"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Seedling Establishment', 2, 8, 15,
    'Cotyledons fully open and first true serrated leaves appear; root system anchors.',
    'Inspect seedling density and check for damping-off or early weed competition.',
    '["Thin overcrowded seedlings to 4-5 cm spacing", "Remove emerging weeds gently by hand", "Water every 1-2 days based on topsoil dryness"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Vegetative Growth', 3, 16, 25,
    'Rapid stem elongation and compound leaf branching; plants gain height and aroma.',
    'Monitor leaf color (pale leaves may indicate low nitrogen) and ensure 4-6 hours of sunlight.',
    '["Apply light organic compost or vermicompost top-dressing", "Maintain consistent moisture without soggy roots", "Check undersides of leaves for aphids"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Canopy & Leaf Development', 4, 26, 35,
    'Dense foliage canopy forms with tender aromatic stems and broad basal leaves.',
    'Watch for powdery mildew in humid weather and avoid overhead watering late in the evening.',
    '["Water at the base of plants in the morning", "Prune any yellowed or damaged lower leaves", "Ensure good air circulation around container"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Harvest Readiness', 5, 36, 45,
    'Plants reach 15-20 cm height with full aromatic foliage; ready for first leaf harvest.',
    'Check stem tenderness before bolting (flowering); harvest before flower stalks appear.',
    '["Harvest outer leaves or cut 3-4 cm above soil for regrowth", "Water lightly after harvesting to support second flush", "Store harvested leaves in cool shade"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  )
) AS v(crop_name, scientific_name, variety, growth_stage, stage_order, start_day, end_day, expected_development, monitoring_instructions, recommended_activities, source_reference)
WHERE NOT EXISTS (
  SELECT 1 FROM public.crop_lifecycle_templates WHERE LOWER(crop_name) = 'coriander'
);


-- ==========================================
-- Crop Lifecycle Templates (Verified Agronomic Data)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.crop_lifecycle_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  crop_name TEXT NOT NULL,
  scientific_name TEXT,
  variety TEXT,
  growth_stage TEXT NOT NULL,
  stage_order INT NOT NULL,
  start_day INT NOT NULL,
  end_day INT NOT NULL,
  expected_development TEXT NOT NULL,
  monitoring_instructions TEXT NOT NULL,
  recommended_activities JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_reference TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crop_lifecycle_crop_name ON public.crop_lifecycle_templates(LOWER(crop_name));

-- Seed verified Coriander (Coriandrum sativum) leafy crop lifecycle (ICAR / TNAU Agritech Portal)
INSERT INTO public.crop_lifecycle_templates (
  crop_name, scientific_name, variety, growth_stage, stage_order, start_day, end_day,
  expected_development, monitoring_instructions, recommended_activities, source_reference
)
SELECT * FROM (VALUES
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Germination', 1, 1, 7,
    'Seeds imbibe moisture and radicle emerges; initial sprout emergence begins toward day 7.',
    'Check topsoil moisture daily; avoid waterlogging or crusting over seeds.',
    '["Light misting or gentle watering to keep top 2 cm moist", "Ensure partial shade if temperatures exceed 32°C", "Check for soil crusting after watering"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Seedling Establishment', 2, 8, 15,
    'Cotyledons fully open and first true serrated leaves appear; root system anchors.',
    'Inspect seedling density and check for damping-off or early weed competition.',
    '["Thin overcrowded seedlings to 4-5 cm spacing", "Remove emerging weeds gently by hand", "Water every 1-2 days based on topsoil dryness"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Vegetative Growth', 3, 16, 25,
    'Rapid stem elongation and compound leaf branching; plants gain height and aroma.',
    'Monitor leaf color (pale leaves may indicate low nitrogen) and ensure 4-6 hours of sunlight.',
    '["Apply light organic compost or vermicompost top-dressing", "Maintain consistent moisture without soggy roots", "Check undersides of leaves for aphids"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Canopy & Leaf Development', 4, 26, 35,
    'Dense foliage canopy forms with tender aromatic stems and broad basal leaves.',
    'Watch for powdery mildew in humid weather and avoid overhead watering late in the evening.',
    '["Water at the base of plants in the morning", "Prune any yellowed or damaged lower leaves", "Ensure good air circulation around container"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  ),
  (
    'Coriander', 'Coriandrum sativum', 'Leafy / General', 'Harvest Readiness', 5, 36, 45,
    'Plants reach 15-20 cm height with full aromatic foliage; ready for first leaf harvest.',
    'Check stem tenderness before bolting (flowering); harvest before flower stalks appear.',
    '["Harvest outer leaves or cut 3-4 cm above soil for regrowth", "Water lightly after harvesting to support second flush", "Store harvested leaves in cool shade"]'::jsonb,
    'ICAR / TNAU Agritech Portal — Coriander Cultivation Guide'
  )
) AS v(crop_name, scientific_name, variety, growth_stage, stage_order, start_day, end_day, expected_development, monitoring_instructions, recommended_activities, source_reference)
WHERE NOT EXISTS (
  SELECT 1 FROM public.crop_lifecycle_templates WHERE LOWER(crop_name) = 'coriander'
);


-- ==========================================
-- Crop Daily Observations (Phase 3)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.crop_daily_observations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plant_id UUID NOT NULL REFERENCES public.farmer_crops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  observation_date DATE NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  image_path TEXT NOT NULL,
  image_url TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crop_obs_plant_date
  ON public.crop_daily_observations(plant_id, observation_date);

ALTER TABLE public.crop_daily_observations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own plant observations" ON public.crop_daily_observations;
CREATE POLICY "Users can view their own plant observations"
  ON public.crop_daily_observations FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own plant observations" ON public.crop_daily_observations;
CREATE POLICY "Users can insert their own plant observations"
  ON public.crop_daily_observations FOR INSERT
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete their own plant observations" ON public.crop_daily_observations;
CREATE POLICY "Users can delete their own plant observations"
  ON public.crop_daily_observations FOR DELETE
  USING (auth.uid() = user_id);


-- ==========================================
-- Crop AI Health Reports (Phase 4)
-- ==========================================
CREATE TABLE IF NOT EXISTS public.crop_ai_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plant_id UUID NOT NULL REFERENCES public.farmer_crops(id) ON DELETE CASCADE,
  observation_id UUID REFERENCES public.crop_daily_observations(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  observed_symptoms JSONB NOT NULL DEFAULT '[]'::jsonb,
  visible_features JSONB NOT NULL DEFAULT '{}'::jsonb,
  possible_health_concerns JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_quality TEXT NOT NULL,
  confidence TEXT NOT NULL,
  limitations TEXT NOT NULL,
  additional_photo_required BOOLEAN NOT NULL DEFAULT false,
  model_used TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_crop_ai_reports_plant_id
  ON public.crop_ai_reports(plant_id, created_at DESC);

ALTER TABLE public.crop_ai_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own plant AI reports" ON public.crop_ai_reports;
CREATE POLICY "Users can view their own plant AI reports"
  ON public.crop_ai_reports FOR SELECT
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert their own plant AI reports" ON public.crop_ai_reports;
CREATE POLICY "Users can insert their own plant AI reports"
  ON public.crop_ai_reports FOR INSERT
  WITH CHECK (auth.uid() = user_id);


-- ==========================================
-- Phase 5: Lifecycle Comparison & Recommendations columns on crop_ai_reports
-- ==========================================
ALTER TABLE public.crop_ai_reports
  ADD COLUMN IF NOT EXISTS expected_growth_stage TEXT,
  ADD COLUMN IF NOT EXISTS observed_growth_stage TEXT,
  ADD COLUMN IF NOT EXISTS lifecycle_comparison TEXT DEFAULT 'UNCERTAIN',
  ADD COLUMN IF NOT EXISTS comparison_reason TEXT,
  ADD COLUMN IF NOT EXISTS recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS next_monitoring_activity TEXT,
  ADD COLUMN IF NOT EXISTS crop_age_days INT;
