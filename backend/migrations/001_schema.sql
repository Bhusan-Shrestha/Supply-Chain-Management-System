-- SCMS database in one file. It works on an empty database and on one that is already running:
-- part 1 creates the tables and reference data only when there are none, part 2 adds what is newer.
-- The API runs it by itself at start. Pasting it into the database's SQL editor (for example Neon)
-- also works and is safe to repeat.
-- It runs at every start, so a later change goes in part 2, written so that repeating it is harmless.

-- ===== Part 1: tables and reference data, for an empty database only =====
DO $schema$
BEGIN
IF to_regclass('public.users') IS NULL THEN

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;

CREATE TABLE public.addresses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name character varying(120) NOT NULL,
    type character varying(30) NOT NULL,
    pan_vat character varying(60),
    mobile character varying(30),
    address jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.batches (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    product_id uuid NOT NULL,
    batch_number character varying(50) NOT NULL,
    manufacturing_date timestamp with time zone,
    expiry_date timestamp with time zone,
    initial_quantity integer DEFAULT 0 NOT NULL,
    current_quantity integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.boms (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    finished_product_id uuid NOT NULL,
    version character varying(30) NOT NULL,
    lines jsonb DEFAULT '[]'::jsonb NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.carts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    lines jsonb DEFAULT '[]'::jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(80) NOT NULL,
    description text,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id uuid
);

CREATE TABLE public.claims (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    reason text NOT NULL,
    decided_at timestamp with time zone,
    decided_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    claimant_id uuid,
    amount character varying(20),
    CONSTRAINT claims_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
);

CREATE TABLE public.exports (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    type character varying(20) DEFAULT 'pdf'::character varying NOT NULL,
    report_type character varying(30) NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    download_url text,
    expires_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    file_name text,
    object_name text,
    error text,
    CONSTRAINT exports_report_type_check CHECK (((report_type)::text = ANY ((ARRAY['orders'::character varying, 'inventory'::character varying])::text[]))),
    CONSTRAINT exports_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'processing'::character varying, 'completed'::character varying, 'failed'::character varying])::text[]))),
    CONSTRAINT exports_type_check CHECK (((type)::text = ANY ((ARRAY['pdf'::character varying, 'excel'::character varying])::text[])))
);

CREATE TABLE public.files (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    filename character varying(255) NOT NULL,
    content_type character varying(100) NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    object_name text,
    purpose character varying(50),
    CONSTRAINT files_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'uploaded'::character varying, 'verified'::character varying, 'rejected'::character varying])::text[])))
);

CREATE TABLE public.item_types (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid,
    name character varying(40) NOT NULL,
    requires_expiry boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.order_lines (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    product_id uuid NOT NULL,
    sku character varying(50) NOT NULL,
    name character varying(120) NOT NULL,
    unit character varying(30) NOT NULL,
    quantity integer NOT NULL,
    unit_price character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    line_subtotal character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    vat_applicable boolean DEFAULT true NOT NULL,
    vat_amount character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    line_total character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    shipped_quantity integer DEFAULT 0 NOT NULL,
    received_quantity integer DEFAULT 0 NOT NULL,
    discrepancy_quantity integer DEFAULT 0 NOT NULL,
    discrepancy_reason text
);

CREATE SEQUENCE public.order_number_seq
    START WITH 1000
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.order_status_history (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    from_status character varying(30),
    to_status character varying(30) NOT NULL,
    actor character varying(20) NOT NULL,
    actor_id uuid NOT NULL,
    actor_name character varying(120),
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT order_status_history_actor_check CHECK (((actor)::text = ANY ((ARRAY['seller'::character varying, 'buyer'::character varying, 'system'::character varying])::text[])))
);

CREATE TABLE public.orders (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_number character varying(50) NOT NULL,
    organization_id uuid NOT NULL,
    seller_organization_id uuid NOT NULL,
    seller_organization_type character varying(30) NOT NULL,
    buyer_organization_id uuid,
    buyer_organization_type character varying(30),
    status character varying(30) DEFAULT 'Pending'::character varying NOT NULL,
    subtotal character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    vat_amount character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    total character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    idempotency_key character varying(128) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    created_by uuid,
    discrepancy_reported boolean DEFAULT false NOT NULL,
    discrepancy_note text,
    CONSTRAINT orders_status_check CHECK (((status)::text = ANY ((ARRAY['Pending'::character varying, 'Approved'::character varying, 'Rejected'::character varying, 'Cancelled'::character varying, 'Processing'::character varying, 'Shipped'::character varying, 'Received'::character varying, 'Completed'::character varying])::text[])))
);

CREATE TABLE public.organizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(120) NOT NULL,
    type character varying(30) NOT NULL,
    pan_vat character varying(60) NOT NULL,
    mobile character varying(30),
    address jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    verified boolean DEFAULT false NOT NULL,
    CONSTRAINT organizations_type_check CHECK (((type)::text = ANY ((ARRAY['manufacturer'::character varying, 'wholesaler'::character varying, 'retailer'::character varying])::text[])))
);

CREATE TABLE public.price_tiers (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    product_id uuid NOT NULL,
    min_quantity integer DEFAULT 1 NOT NULL,
    unit_price character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.product_images (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    product_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    object_name text NOT NULL,
    image_url text,
    alt_text character varying(200),
    sort_order integer DEFAULT 0 NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.production_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    bom_id uuid NOT NULL,
    output_quantity integer NOT NULL,
    output_batch_id uuid,
    wastage integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.products (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    category_id uuid,
    sku character varying(50) NOT NULL,
    name character varying(120) NOT NULL,
    description text,
    unit character varying(30) DEFAULT 'piece'::character varying NOT NULL,
    price character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    vat_applicable boolean DEFAULT true NOT NULL,
    moq integer DEFAULT 1 NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    item_type character varying(40) DEFAULT 'material'::character varying NOT NULL,
    manufacturing_date date NOT NULL,
    expiry_date date
);

CREATE TABLE public.reference_districts (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    province_id uuid NOT NULL,
    name character varying(80) NOT NULL,
    code character varying(10) NOT NULL
);

CREATE TABLE public.reference_local_levels (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    district_id uuid NOT NULL,
    name character varying(80) NOT NULL,
    code character varying(10) NOT NULL
);

CREATE TABLE public.reference_provinces (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(80) NOT NULL,
    code character varying(10) NOT NULL
);

CREATE TABLE public.returns (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    reason text NOT NULL,
    pickup_requested boolean DEFAULT false NOT NULL,
    pickup_completed boolean DEFAULT false NOT NULL,
    stock_returned boolean DEFAULT false NOT NULL,
    decided_at timestamp with time zone,
    decided_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT returns_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'completed'::character varying])::text[])))
);

CREATE TABLE public.review_replies (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    review_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    reviewer_id uuid NOT NULL,
    reviewer_name character varying(120) NOT NULL,
    comment text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.reviews (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    product_id uuid NOT NULL,
    order_id uuid,
    reviewer_id uuid NOT NULL,
    reviewer_name character varying(120) NOT NULL,
    rating integer NOT NULL,
    comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT reviews_rating_check CHECK (((rating >= 1) AND (rating <= 5)))
);

CREATE TABLE public.sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    refresh_token_hash character varying(255) NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked boolean DEFAULT false NOT NULL,
    remember_me boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    previous_refresh_token_hash text,
    rotated_at timestamp with time zone
);

CREATE TABLE public.shipments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    order_id uuid NOT NULL,
    carrier character varying(100),
    tracking_number character varying(100),
    status character varying(30) DEFAULT 'pending'::character varying NOT NULL,
    assigned_at timestamp with time zone,
    dispatched_at timestamp with time zone,
    delivered_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    delivery_address text,
    expected_date timestamp with time zone,
    shipment_note text,
    return_reason text,
    CONSTRAINT shipments_status_check CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'assigned'::character varying, 'dispatched'::character varying, 'in_transit'::character varying, 'delivered'::character varying, 'returned'::character varying])::text[])))
);

CREATE TABLE public.stock_balances (
    product_id uuid NOT NULL,
    on_hand integer DEFAULT 0 NOT NULL,
    reserved integer DEFAULT 0 NOT NULL,
    available integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE public.stock_movements (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    product_id uuid NOT NULL,
    batch_id uuid,
    type character varying(20) NOT NULL,
    quantity integer NOT NULL,
    reference character varying(100),
    reason character varying(200) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stock_movements_type_check CHECK (((type)::text = ANY ((ARRAY['IN'::character varying, 'OUT'::character varying, 'ADJUSTMENT'::character varying, 'TRANSFER'::character varying])::text[])))
);

CREATE TABLE public.stock_reservations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    product_id uuid NOT NULL,
    quantity integer DEFAULT 0 NOT NULL,
    status character varying(20) DEFAULT 'active'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    order_id uuid,
    unit_price character varying(20) DEFAULT '0.00'::character varying NOT NULL,
    CONSTRAINT stock_reservations_status_check CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'released'::character varying, 'consumed'::character varying])::text[])))
);

CREATE TABLE public.trade_rules (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    seller_organization_type character varying(30) NOT NULL,
    buyer_organization_type character varying(30) NOT NULL,
    allowed boolean DEFAULT true NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT trade_rules_buyer_organization_type_check CHECK (((buyer_organization_type)::text = ANY ((ARRAY['manufacturer'::character varying, 'wholesaler'::character varying, 'retailer'::character varying])::text[]))),
    CONSTRAINT trade_rules_seller_organization_type_check CHECK (((seller_organization_type)::text = ANY ((ARRAY['manufacturer'::character varying, 'wholesaler'::character varying, 'retailer'::character varying])::text[])))
);

CREATE TABLE public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name character varying(120) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    kind character varying(30) DEFAULT 'org_admin'::character varying NOT NULL,
    organization_id uuid,
    organization_name character varying(120),
    organization_type character varying(30),
    verified boolean DEFAULT false NOT NULL,
    locked boolean DEFAULT false NOT NULL,
    locked_until timestamp with time zone,
    failed_attempts integer DEFAULT 0 NOT NULL,
    verification_token_hash character varying(255),
    reset_token_hash character varying(255),
    permissions jsonb DEFAULT '[]'::jsonb NOT NULL,
    active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    reset_token_expires_at timestamp with time zone,
    phone character varying(30)
);

INSERT INTO public.item_types VALUES ('295f86e8-2c9f-439f-ba27-99e534664a1b', NULL, 'Food', true, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('e5c28e84-1db7-4197-8c12-cd48fd91f151', NULL, 'Beverage', true, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('5a9ad66f-b14e-47c4-8ebf-bfe06bb9a92c', NULL, 'Medicine', true, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('60bf11b0-dc6b-41ab-8eab-e8f5092b6697', NULL, 'Cosmetic', true, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('e014a55f-5989-42b3-9832-ce0191963d7e', NULL, 'Material', false, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('ca9a6b0b-3144-4bdd-9bd8-1940105ec9e8', NULL, 'Chemical', false, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('db62488d-9520-4ac2-aa0f-ba7ae680e093', NULL, 'Electronics', false, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('7335c93d-9e8e-4eae-b2d6-39c005e0ab63', NULL, 'Clothing', false, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('6801f3d9-5c3e-4433-a323-a7ab475bc14a', NULL, 'Packaging', false, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('d64fbc1a-ca16-4a19-9daf-c501dcd9d21c', NULL, 'Machinery', false, '2026-12-14 05:28:28.428258+00');
INSERT INTO public.item_types VALUES ('5213c46e-1158-4748-9e05-a984c4a7470d', NULL, 'Other', false, '2026-12-14 05:28:28.428258+00');

INSERT INTO public.reference_districts VALUES ('fb6e452b-d868-4bca-9187-78e1367c8782', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Kathmandu', 'KTM');
INSERT INTO public.reference_districts VALUES ('e5dc6564-c682-4b5e-9e81-5e5316ced31f', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Lalitpur', 'LTP');
INSERT INTO public.reference_districts VALUES ('2aafda22-8e21-4fd9-8b69-ebc19b4fc7d6', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Bhaktapur', 'BKT');
INSERT INTO public.reference_districts VALUES ('c3a5c4cd-b0bb-42f0-87db-046e8fbed832', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Nuwakot', 'NWK');
INSERT INTO public.reference_districts VALUES ('d382187b-a218-49f0-ad0c-b6346fdfbb2a', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Kavrepalanchowk', 'KVP');
INSERT INTO public.reference_districts VALUES ('5bf4e8a8-ab9d-49cc-b3e6-4afe75f760f6', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Dhading', 'DHD');
INSERT INTO public.reference_districts VALUES ('5b8cfdbd-0d73-48e0-9dc4-cfb99cd272cb', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Rasuwa', 'RSU');
INSERT INTO public.reference_districts VALUES ('35dcfd20-51c1-4a3c-8c49-d619c82fd420', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Sindhupalchowk', 'SNP');
INSERT INTO public.reference_districts VALUES ('daf0a5e4-4109-486d-815d-fc25b0c293da', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Makwanpur', 'MKP');
INSERT INTO public.reference_districts VALUES ('f026e538-328d-4655-a39a-47529ab2287b', '09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Chitwan', 'CTW');
INSERT INTO public.reference_districts VALUES ('26ca408f-48e1-49ce-8068-6761e31afe10', '0b727008-4f01-4726-9120-42782132b93b', 'Gorkha', 'GRK');
INSERT INTO public.reference_districts VALUES ('2b337f81-ee1b-4849-af1d-c276c3b212b0', '0b727008-4f01-4726-9120-42782132b93b', 'Lamjung', 'LMJ');
INSERT INTO public.reference_districts VALUES ('950fa370-138d-438b-9760-cf69e8f9d2fa', '0b727008-4f01-4726-9120-42782132b93b', 'Tanahun', 'TNH');
INSERT INTO public.reference_districts VALUES ('a7756734-7ffc-4f1f-bba6-583cfc9bf6d0', '0b727008-4f01-4726-9120-42782132b93b', 'Syangja', 'SYJ');
INSERT INTO public.reference_districts VALUES ('ff27a0d1-fa8f-4c85-979b-f1a33cbf66c6', '0b727008-4f01-4726-9120-42782132b93b', 'Kaski', 'KSK');
INSERT INTO public.reference_districts VALUES ('0e536802-45bc-48ca-ae24-888e1604370e', '0b727008-4f01-4726-9120-42782132b93b', 'Manang', 'MNG');
INSERT INTO public.reference_districts VALUES ('d724ce03-32b0-47ef-a6fc-436584c5581e', '0b727008-4f01-4726-9120-42782132b93b', 'Mustang', 'MST');
INSERT INTO public.reference_districts VALUES ('acd82d94-65ab-4c7d-8864-11d2924ddaa8', '0b727008-4f01-4726-9120-42782132b93b', 'Myagdi', 'MYG');
INSERT INTO public.reference_districts VALUES ('06eca13f-b0bb-4307-b245-fc39cc365586', '0b727008-4f01-4726-9120-42782132b93b', 'Parbat', 'PRB');
INSERT INTO public.reference_districts VALUES ('3f1d5c31-c959-4b72-a784-c0ce5532be40', '0b727008-4f01-4726-9120-42782132b93b', 'Baglung', 'BGL');
INSERT INTO public.reference_districts VALUES ('e40351f3-5839-4a28-ab5f-c485ebbbec73', '0b727008-4f01-4726-9120-42782132b93b', 'Nawalpur', 'NWP');
INSERT INTO public.reference_districts VALUES ('8bc29126-ef63-4203-a3aa-7e6353ad1bc3', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Dolpa', 'DLP');
INSERT INTO public.reference_districts VALUES ('205b4c9e-dc13-48a5-ab03-3e223e052999', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Mugu', 'MGU');
INSERT INTO public.reference_districts VALUES ('46467302-f4f6-4cba-b0a5-147327a04b87', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Humla', 'HML');
INSERT INTO public.reference_districts VALUES ('ea22866b-df91-4f6f-ae5d-9d252216316e', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Jumla', 'JML');
INSERT INTO public.reference_districts VALUES ('2859e1a4-6cc5-469b-a174-fc6bb801c3e2', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Kalikot', 'KLK');
INSERT INTO public.reference_districts VALUES ('704bbd51-a1d0-4dbb-82d3-9030ac1ef945', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Dailekh', 'DLK');
INSERT INTO public.reference_districts VALUES ('4bf9bb84-a628-46b3-bd53-8f637b496c7d', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Jajarkot', 'JJK');
INSERT INTO public.reference_districts VALUES ('ce49dcdb-6d97-48c8-9f42-68fd7b11ea4d', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Rukum West', 'RUW');
INSERT INTO public.reference_districts VALUES ('4f6bdc29-6db9-4887-a3e4-be706afa5cf2', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Salyan', 'SLN');
INSERT INTO public.reference_districts VALUES ('d4605716-c754-4422-9761-d337deb6e2b9', 'a4154d64-308e-4a14-9825-d7a5385fa28d', 'Surkhet', 'SRK');
INSERT INTO public.reference_districts VALUES ('287c25ed-2480-476c-8049-84a3decefadc', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Rukum East', 'RUE');
INSERT INTO public.reference_districts VALUES ('07e0079b-8e67-4360-938c-ea584b1f846f', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Rolpa', 'RLP');
INSERT INTO public.reference_districts VALUES ('6d405157-295a-4a68-8ca2-ea5389f3eb7e', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Pyuthan', 'PYT');
INSERT INTO public.reference_districts VALUES ('5d2935c0-544b-4691-942c-27b952e1c5f1', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Gulmi', 'GLM');
INSERT INTO public.reference_districts VALUES ('f2e071a9-09b7-4ac4-a988-55fab6897503', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Arghakhanchi', 'ARK');
INSERT INTO public.reference_districts VALUES ('35982099-7c13-4791-ac78-910bea012507', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Palpa', 'PLP');
INSERT INTO public.reference_districts VALUES ('38d7dbd8-fccd-4170-9983-1e6d95b29f4b', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Kapilvastu', 'KPV');
INSERT INTO public.reference_districts VALUES ('1eaff04c-662c-4da2-94ba-1c088cee4296', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Rupandehi', 'RPD');
INSERT INTO public.reference_districts VALUES ('16a1cc47-a6ad-48ec-8950-334ae4281497', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Nawalparasi West', 'NPW');
INSERT INTO public.reference_districts VALUES ('62617cb2-4e72-48a4-ab9a-da2e85d6e124', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Dang', 'DNG');
INSERT INTO public.reference_districts VALUES ('47601f84-7091-48c7-b7f8-71485b96bded', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Banke', 'BNK');
INSERT INTO public.reference_districts VALUES ('b91806cb-c374-4804-be4a-2e5a6ba6e32c', '1ada5cb4-d75a-401c-a592-a503d342b53b', 'Bardiya', 'BRD');
INSERT INTO public.reference_districts VALUES ('a5e26e59-b5ee-4735-a9b1-df703e50073e', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Saptari', 'SPT');
INSERT INTO public.reference_districts VALUES ('c00bed6c-c249-4653-8f6f-6ca2ef39724f', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Siraha', 'SRH');
INSERT INTO public.reference_districts VALUES ('525c9300-3efa-4e85-9046-bccd49dc60fe', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Dhanusha', 'DNS');
INSERT INTO public.reference_districts VALUES ('72b1ed1b-67a6-4e43-b8f4-be8c3162ef2d', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Mahottari', 'MHT');
INSERT INTO public.reference_districts VALUES ('32cbf5f1-e523-4385-8e66-9e0667f4717f', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Sarlahi', 'SLH');
INSERT INTO public.reference_districts VALUES ('8ad781d5-c15b-44b3-a913-9dd3359b0eac', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Rautahat', 'RTH');
INSERT INTO public.reference_districts VALUES ('022368ab-11c4-47f6-a729-fb0e0d0ef6e0', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Bara', 'BAR');
INSERT INTO public.reference_districts VALUES ('5b58aa7f-f618-4102-bab3-36ec416ff978', '9683be50-ab9f-4f00-83b1-3b7548292da7', 'Parsa', 'PRS');
INSERT INTO public.reference_districts VALUES ('9f995cdd-b616-4b87-bf37-9a3e3eb2b913', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Bajura', 'BJR');
INSERT INTO public.reference_districts VALUES ('b116ee80-0b41-401a-944d-de83bb2c7e70', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Bajhang', 'BJH');
INSERT INTO public.reference_districts VALUES ('3af11ded-1db9-4814-aa54-a9e90ba94f96', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Darchula', 'DCH');
INSERT INTO public.reference_districts VALUES ('9dcece8b-a384-4b18-9f89-9cbdeb192fa2', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Baitadi', 'BTD');
INSERT INTO public.reference_districts VALUES ('c9a51eb1-4754-43e1-92d5-9cac4e2dfffd', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Dadeldhura', 'DDH');
INSERT INTO public.reference_districts VALUES ('d3ef5a74-cb9a-4396-bb82-60722eba86db', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Doti', 'DOT');
INSERT INTO public.reference_districts VALUES ('9684f0b7-a82b-4dd6-aff5-bf3716171587', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Achham', 'ACH');
INSERT INTO public.reference_districts VALUES ('2721d22b-1b4a-4f1f-ac85-16dfae7e0fe8', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Kailali', 'KLL');
INSERT INTO public.reference_districts VALUES ('89f7d2cb-a8a2-4316-8f34-5d02da507326', '21694789-6f19-4d67-ba5d-1e83c337afc6', 'Kanchanpur', 'KCP');
INSERT INTO public.reference_districts VALUES ('ce6f699f-f2a3-44d9-868b-c4546631bbe1', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Taplejung', 'TPJ');
INSERT INTO public.reference_districts VALUES ('a963d709-758c-40fd-9da0-23412c3ac19a', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Panchthar', 'PCT');
INSERT INTO public.reference_districts VALUES ('5cf35847-5adb-424f-858e-eb4be8dc6161', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Ilam', 'ILM');
INSERT INTO public.reference_districts VALUES ('31e52821-3266-423a-b786-c9186d598c7b', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Jhapa', 'JHP');
INSERT INTO public.reference_districts VALUES ('0a140ade-1ccb-4721-851d-0a0af1b0bcd0', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Morang', 'MRG');
INSERT INTO public.reference_districts VALUES ('c240d3b5-c998-4262-9608-401cf616f7ac', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Sunsari', 'SNR');
INSERT INTO public.reference_districts VALUES ('3ecccfaf-855d-482f-814b-abc65cc41d94', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Dhankuta', 'DHK');
INSERT INTO public.reference_districts VALUES ('55112eb6-fcc0-4753-9a76-8c4a4ad1f040', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Terhathum', 'TRH');
INSERT INTO public.reference_districts VALUES ('e4ab6142-de1f-47d0-8f4f-e85e205b2d25', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Sankhuwasabha', 'SKW');
INSERT INTO public.reference_districts VALUES ('0387726b-448a-43ec-98d8-b1757583593a', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Bhojpur', 'BJP');
INSERT INTO public.reference_districts VALUES ('3813c238-31e1-49c8-bea1-49d81007333e', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Solukhumbu', 'SLK');
INSERT INTO public.reference_districts VALUES ('b7a926d0-6e6f-49de-9202-89318eefcaae', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Okhaldhunga', 'OKH');
INSERT INTO public.reference_districts VALUES ('aab688c1-e418-49b5-8eb2-28deadc17a8e', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Khotang', 'KHT');
INSERT INTO public.reference_districts VALUES ('1147e2ef-19f8-439b-9af7-4fc3bfe18551', 'eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Udayapur', 'UDP');

INSERT INTO public.reference_local_levels VALUES ('4aa9a27b-d0d4-4395-a111-cce9252a0b0a', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Kathmandu Metropolitan City', 'KMC');
INSERT INTO public.reference_local_levels VALUES ('b5981dcf-4f1c-44db-abf3-9f4f6fd13af1', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Lalitpur Metropolitan City', 'LMC');
INSERT INTO public.reference_local_levels VALUES ('0b3f9a63-218a-428b-8a13-9619b72c25a2', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Bhaktapur Municipality', 'BPM');
INSERT INTO public.reference_local_levels VALUES ('1d5821db-c70c-41ee-990c-e67d20359996', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Madhyapur Thimi Municipality', 'MPT');
INSERT INTO public.reference_local_levels VALUES ('eb7a8f0d-a0a1-4262-b29f-e35f6a408f32', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Kirtipur Municipality', 'KPM');
INSERT INTO public.reference_local_levels VALUES ('69e4ea69-6080-46d6-900d-24276d8ad295', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Tokha Municipality', 'TKH');
INSERT INTO public.reference_local_levels VALUES ('b20d8070-ed2a-4144-a307-729ae3f93683', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Gokarneshwar Municipality', 'GKE');
INSERT INTO public.reference_local_levels VALUES ('685ab3ed-7ffd-482c-804d-9bb5fb81183b', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Chandragiri Municipality', 'CGR');
INSERT INTO public.reference_local_levels VALUES ('2a825b62-e81b-4880-b4d8-fc9ba5a24747', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Nagarjun Municipality', 'NJN');
INSERT INTO public.reference_local_levels VALUES ('723400b7-ae2c-488a-bb3d-8bff479060b8', 'fb6e452b-d868-4bca-9187-78e1367c8782', 'Budhanilkantha Municipality', 'BNK');

INSERT INTO public.reference_provinces VALUES ('09c38b84-e6c3-4cac-9eee-7d1c70a38d97', 'Bagmati', 'BA');
INSERT INTO public.reference_provinces VALUES ('0b727008-4f01-4726-9120-42782132b93b', 'Gandaki', 'GA');
INSERT INTO public.reference_provinces VALUES ('a4154d64-308e-4a14-9825-d7a5385fa28d', 'Karnali', 'KA');
INSERT INTO public.reference_provinces VALUES ('1ada5cb4-d75a-401c-a592-a503d342b53b', 'Lumbini', 'LU');
INSERT INTO public.reference_provinces VALUES ('9683be50-ab9f-4f00-83b1-3b7548292da7', 'Madhesh', 'MD');
INSERT INTO public.reference_provinces VALUES ('21694789-6f19-4d67-ba5d-1e83c337afc6', 'Sudurpashchim', 'SU');
INSERT INTO public.reference_provinces VALUES ('eb94fbc9-3dfb-4255-b5ed-9a8a3ba10b30', 'Koshi', 'KO');

INSERT INTO public.trade_rules VALUES ('61c7d43c-5ae5-40ee-8342-8466b6a6d257', 'manufacturer', 'manufacturer', true, 'Manufacturer can sell to manufacturer', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('c2b82832-3bee-4260-85d1-5eb7d51afc14', 'manufacturer', 'wholesaler', true, 'Manufacturer can sell to wholesaler', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('a4b93ff7-9c68-488a-ae81-edd00b0c8f9d', 'manufacturer', 'retailer', false, 'Retailers cannot buy directly from manufacturers', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('dcb5a0e6-d5e2-4608-9def-ed6d9b2ebb00', 'wholesaler', 'manufacturer', false, 'Wholesalers cannot buy from manufacturers as sellers', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('fb9490ce-2a5f-417a-8f15-2b4089fae216', 'wholesaler', 'wholesaler', true, 'Wholesaler can sell to wholesaler', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('b6255cd4-12ca-4b87-949a-759613f3d700', 'wholesaler', 'retailer', true, 'Wholesaler can sell to retailer', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('627fb4f4-3dfc-4ef9-bc70-5df91972e412', 'retailer', 'manufacturer', false, 'Retailers cannot sell to manufacturers', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('ec5931bc-52f6-4ced-a07e-4a5f23d30ed6', 'retailer', 'wholesaler', false, 'Retailers cannot sell to wholesalers', '2026-12-14 05:28:25.41918+00');
INSERT INTO public.trade_rules VALUES ('ff9dd740-a285-4a94-a49e-3231de0eaa81', 'retailer', 'retailer', false, 'No self-trading between retailers', '2026-12-14 05:28:25.41918+00');

PERFORM pg_catalog.setval('public.order_number_seq', 1000, false);

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.batches
    ADD CONSTRAINT batches_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.boms
    ADD CONSTRAINT boms_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.exports
    ADD CONSTRAINT exports_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.files
    ADD CONSTRAINT files_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.item_types
    ADD CONSTRAINT item_types_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.order_lines
    ADD CONSTRAINT order_lines_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_idempotency_key_key UNIQUE (idempotency_key);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_order_number_key UNIQUE (order_number);

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pan_vat_key UNIQUE (pan_vat);

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.price_tiers
    ADD CONSTRAINT price_tiers_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.production_runs
    ADD CONSTRAINT production_runs_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reference_districts
    ADD CONSTRAINT reference_districts_code_key UNIQUE (code);

ALTER TABLE ONLY public.reference_districts
    ADD CONSTRAINT reference_districts_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reference_local_levels
    ADD CONSTRAINT reference_local_levels_code_key UNIQUE (code);

ALTER TABLE ONLY public.reference_local_levels
    ADD CONSTRAINT reference_local_levels_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reference_provinces
    ADD CONSTRAINT reference_provinces_code_key UNIQUE (code);

ALTER TABLE ONLY public.reference_provinces
    ADD CONSTRAINT reference_provinces_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.returns
    ADD CONSTRAINT returns_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.review_replies
    ADD CONSTRAINT review_replies_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_balances
    ADD CONSTRAINT stock_balances_pkey PRIMARY KEY (product_id);

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT stock_reservations_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.trade_rules
    ADD CONSTRAINT trade_rules_pkey PRIMARY KEY (id);

ALTER TABLE ONLY public.trade_rules
    ADD CONSTRAINT trade_rules_seller_organization_type_buyer_organization_typ_key UNIQUE (seller_organization_type, buyer_organization_type);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_email_key UNIQUE (email);

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);

CREATE INDEX idx_addresses_org ON public.addresses USING btree (organization_id);

CREATE INDEX idx_batches_org_expiry ON public.batches USING btree (organization_id, expiry_date);

CREATE INDEX idx_batches_product ON public.batches USING btree (product_id);

CREATE UNIQUE INDEX idx_carts_organization ON public.carts USING btree (organization_id);

CREATE INDEX idx_claims_order ON public.claims USING btree (order_id);

CREATE INDEX idx_exports_org ON public.exports USING btree (organization_id);

CREATE INDEX idx_files_org ON public.files USING btree (organization_id);

CREATE UNIQUE INDEX idx_item_types_scope_name ON public.item_types USING btree (COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid), lower((name)::text));

CREATE INDEX idx_order_lines_order ON public.order_lines USING btree (order_id);

CREATE INDEX idx_order_status_history_order ON public.order_status_history USING btree (order_id);

CREATE INDEX idx_orders_buyer_created ON public.orders USING btree (buyer_organization_id, created_at DESC);

CREATE INDEX idx_orders_created_by ON public.orders USING btree (created_by);

CREATE INDEX idx_orders_org ON public.orders USING btree (organization_id);

CREATE INDEX idx_orders_seller_created ON public.orders USING btree (seller_organization_id, created_at DESC);

CREATE INDEX idx_orders_status ON public.orders USING btree (status);

CREATE INDEX idx_product_images_org ON public.product_images USING btree (organization_id);

CREATE INDEX idx_product_images_primary ON public.product_images USING btree (product_id, is_primary);

CREATE INDEX idx_product_images_product ON public.product_images USING btree (product_id);

CREATE INDEX idx_products_org ON public.products USING btree (organization_id);

CREATE UNIQUE INDEX idx_products_org_sku ON public.products USING btree (organization_id, sku);

CREATE INDEX idx_products_sku ON public.products USING btree (sku);

CREATE INDEX idx_returns_order ON public.returns USING btree (order_id);

CREATE INDEX idx_reviews_product ON public.reviews USING btree (product_id);

CREATE INDEX idx_sessions_token ON public.sessions USING btree (refresh_token_hash);

CREATE INDEX idx_sessions_user ON public.sessions USING btree (user_id);

CREATE UNIQUE INDEX idx_shipments_one_live_per_order ON public.shipments USING btree (order_id) WHERE ((status)::text <> 'returned'::text);

CREATE INDEX idx_shipments_order ON public.shipments USING btree (order_id);

CREATE INDEX idx_stock_movements_batch ON public.stock_movements USING btree (batch_id) WHERE (batch_id IS NOT NULL);

CREATE INDEX idx_stock_movements_org_created ON public.stock_movements USING btree (organization_id, created_at DESC);

CREATE INDEX idx_stock_movements_product ON public.stock_movements USING btree (product_id);

CREATE INDEX idx_stock_reservations_active_order ON public.stock_reservations USING btree (order_id, product_id) WHERE ((status)::text = 'active'::text);

CREATE INDEX idx_stock_reservations_org ON public.stock_reservations USING btree (organization_id);

CREATE INDEX idx_stock_reservations_product ON public.stock_reservations USING btree (product_id);

CREATE INDEX idx_trade_rules_seller_buyer ON public.trade_rules USING btree (seller_organization_type, buyer_organization_type);

CREATE INDEX idx_users_org ON public.users USING btree (organization_id);

CREATE INDEX idx_users_phone ON public.users USING btree (phone);

ALTER TABLE ONLY public.addresses
    ADD CONSTRAINT addresses_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.batches
    ADD CONSTRAINT batches_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.batches
    ADD CONSTRAINT batches_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.boms
    ADD CONSTRAINT boms_finished_product_id_fkey FOREIGN KEY (finished_product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.boms
    ADD CONSTRAINT boms_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.carts
    ADD CONSTRAINT carts_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_claimant_id_fkey FOREIGN KEY (claimant_id) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.claims
    ADD CONSTRAINT claims_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.exports
    ADD CONSTRAINT exports_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.files
    ADD CONSTRAINT files_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.item_types
    ADD CONSTRAINT item_types_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.order_lines
    ADD CONSTRAINT order_lines_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.order_lines
    ADD CONSTRAINT order_lines_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.order_status_history
    ADD CONSTRAINT order_status_history_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_buyer_organization_id_fkey FOREIGN KEY (buyer_organization_id) REFERENCES public.organizations(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.orders
    ADD CONSTRAINT orders_seller_organization_id_fkey FOREIGN KEY (seller_organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.price_tiers
    ADD CONSTRAINT price_tiers_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.price_tiers
    ADD CONSTRAINT price_tiers_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.product_images
    ADD CONSTRAINT product_images_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.production_runs
    ADD CONSTRAINT production_runs_bom_id_fkey FOREIGN KEY (bom_id) REFERENCES public.boms(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.production_runs
    ADD CONSTRAINT production_runs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.production_runs
    ADD CONSTRAINT production_runs_output_batch_id_fkey FOREIGN KEY (output_batch_id) REFERENCES public.batches(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reference_districts
    ADD CONSTRAINT reference_districts_province_id_fkey FOREIGN KEY (province_id) REFERENCES public.reference_provinces(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reference_local_levels
    ADD CONSTRAINT reference_local_levels_district_id_fkey FOREIGN KEY (district_id) REFERENCES public.reference_districts(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.returns
    ADD CONSTRAINT returns_decided_by_fkey FOREIGN KEY (decided_by) REFERENCES public.users(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.returns
    ADD CONSTRAINT returns_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.returns
    ADD CONSTRAINT returns_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.review_replies
    ADD CONSTRAINT review_replies_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.review_replies
    ADD CONSTRAINT review_replies_review_id_fkey FOREIGN KEY (review_id) REFERENCES public.reviews(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.review_replies
    ADD CONSTRAINT review_replies_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.reviews
    ADD CONSTRAINT reviews_reviewer_id_fkey FOREIGN KEY (reviewer_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.shipments
    ADD CONSTRAINT shipments_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_balances
    ADD CONSTRAINT stock_balances_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_batch_id_fkey FOREIGN KEY (batch_id) REFERENCES public.batches(id) ON DELETE SET NULL;

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_movements
    ADD CONSTRAINT stock_movements_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT stock_reservations_order_id_fkey FOREIGN KEY (order_id) REFERENCES public.orders(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT stock_reservations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;

ALTER TABLE ONLY public.stock_reservations
    ADD CONSTRAINT stock_reservations_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;

END IF;
END
$schema$;

-- ===== Part 2: columns added since (each is skipped when it is already there) =====

-- The address an order is delivered to, copied onto the order when it is placed.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_address jsonb;

-- Emailed verification codes last one hour, with ten guesses an hour for each account.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS verification_expires_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_window_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_attempts integer NOT NULL DEFAULT 0;

-- A product is on the marketplace only after its owner sends it there from Inventory.
ALTER TABLE products ADD COLUMN IF NOT EXISTS listed boolean NOT NULL DEFAULT false;

-- One price for each quantity of a product. Old duplicates are left for their owner to remove.
DO $tiers$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS idx_price_tiers_quantity ON price_tiers (product_id, min_quantity);
EXCEPTION WHEN unique_violation THEN
  RAISE WARNING 'Two price tiers share a quantity. Delete the extra one on the Price tiers page.';
END
$tiers$;

CREATE TABLE IF NOT EXISTS public.schema_migrations (
  filename TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.schema_migrations (filename) VALUES ('001_schema.sql') ON CONFLICT DO NOTHING;
