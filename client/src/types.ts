export type ElementCode = 'metal' | 'wood' | 'water' | 'fire' | 'earth';
export type LevelKey = 'best' | 'secondary' | 'peace' | 'consume' | 'avoid';
export type BodyPartCode = 'inner' | 'top' | 'bottom' | 'outerwear' | 'dress' | 'shoes' | 'bag' | 'accessory';
export type Thickness = '薄' | '中等' | '厚';
export type Season = '春' | '夏' | '秋' | '冬';
export type ClothingStatus = '可用' | '已穿' | '停用';
export type SourceKey = 'official' | 'manual' | 'calculated';

export interface ElementTheme {
  element_name: string;
  color: string;
  soft: string;
  ink: string;
  order: number;
}

export interface ColorItem {
  name: string;
  hex: string;
}

export interface ElementColorConfig {
  element_name: string;
  colors: string[];
  key_colors: string[];
  color_items: ColorItem[];
}

export interface LevelMeta {
  key: LevelKey;
  name: string;
  alias?: string;
  meaning: string;
  score: number;
}

export interface ColorLevel {
  key: LevelKey;
  name: string;
  alias?: string;
  meaning: string;
  score: number;
  element: ElementCode | null;
  element_name: string;
  colors: string[];
  key_colors: string[];
  color_items: ColorItem[];
}

export interface SubCategoryInfo {
  group: string;
  body_part: BodyPartCode;
  material: string;
  thickness: Thickness;
  temp: [number, number];
  seasons: Season[];
  tags: string[];
  preview: string;
}

export interface AppConfig {
  elements: Record<ElementCode, ElementTheme>;
  element_order: ElementCode[];
  element_colors: Record<ElementCode, ElementColorConfig>;
  colors_by_name: Record<string, { name: string; hex: string; element: ElementCode; element_name: string }>;
  levels: LevelMeta[];
  rules: Record<ElementCode, Record<LevelKey, ElementCode[]>>;
  body_parts: Record<BodyPartCode, { name: string; order: number }>;
  body_part_order: BodyPartCode[];
  category_groups: Record<string, { name: string; order: number }>;
  category_order: string[];
  categories: Record<string, string[]>;
  sub_categories: Record<string, SubCategoryInfo>;
  sub_category_order: string[];
  materials: string[];
  thicknesses: Thickness[];
  seasons: Season[];
  default_tags: string[];
  server: {
    today: string;
    vision_enabled: boolean;
    common_cities: string[];
    official_range: { start: string; end: string };
    weights: { color: number; temperature: number };
  };
}

export interface Clothing {
  id: string;
  user_id?: string;
  image_url: string;
  name: string;
  category: string;
  category_name: string;
  sub_category: string;
  body_part: BodyPartCode;
  body_part_name: string;
  main_color: string;
  main_color_hex: string;
  secondary_colors: string[];
  element: ElementCode;
  element_name: string;
  material: string;
  thickness: Thickness;
  temperature_min: number;
  temperature_max: number;
  season: Season[];
  tags: string[];
  status: ClothingStatus;
  created_at: string;
  updated_at: string;
}

export interface ClothingFormValue {
  name: string;
  category: string;
  sub_category: string;
  body_part: BodyPartCode;
  main_color: string;
  secondary_colors: string[];
  element: ElementCode;
  material: string;
  thickness: Thickness;
  temperature_min: number;
  temperature_max: number;
  season: Season[];
  tags: string[];
  status: ClothingStatus;
}

export interface WardrobeStats {
  total: number;
  by_body_part: Record<string, number> & { shoes_bag: number };
  by_element: Record<ElementCode, number>;
  by_status: Record<string, number>;
}

export interface ProfileStats {
  clothing_count: number;
  correction_count: number;
  outfit_record_count: number;
  learned_rule_count: number;
}

export interface Profile {
  id: string;
  nickname: string;
  city: string;
  created_at: string;
  updated_at?: string;
  stats: ProfileStats;
}

export interface RecognitionResult {
  draft_id: string;
  image_url: string;
  filename: string;
  name: string;
  category: string;
  sub_category: string;
  category_group: string;
  category_group_name: string;
  body_part: string;
  body_part_code: BodyPartCode;
  main_color: string;
  main_color_hex: string;
  secondary_colors: string[];
  element: string;
  element_code: ElementCode;
  material: string;
  thickness: Thickness;
  temperature_min: number;
  temperature_max: number;
  season: Season[];
  tags: string[];
  source: string;
  source_label: string;
  confidence: { category: number; color: number };
  needs_review: boolean;
  notes: string[];
  created_at: string;
  status?: string;
}

export interface Weather {
  city: string;
  date: string;
  low_temp: number;
  high_temp: number;
  weather_text: string;
  wind: string;
  humidity: number | null;
}

export interface OutfitItem {
  slot: string;
  slot_label: string;
  level: { key: LevelKey; name: string; score: number; meaning: string };
  clothing: Clothing;
}

export interface Outfit {
  id: string;
  scheme: string;
  scheme_name: string;
  title: string;
  score: number;
  color_score: number;
  temperature_score: number;
  items: OutfitItem[];
  badges: string[];
  reason: string;
  note: string | null;
  is_repeat: boolean;
  has_outerwear: boolean;
  needs_outerwear: boolean;
  score_breakdown: {
    color_score: number;
    temperature_score: number;
    formula: string;
    weights: Record<string, number>;
    accessory_score: number;
  };
  signature?: string;
}

export interface MissingDetail {
  label: string;
  part: string;
  kind: string;
}

export interface DailyResponse {
  date: string;
  weekday: string;
  city: string;
  element: ElementCode;
  element_name: string;
  element_source: SourceKey;
  element_source_label: string;
  element_id: number | null;
  lunar_date: string | null;
  color_rules: Record<LevelKey, ElementCode[]>;
  color_levels: ColorLevel[];
  weather: Weather | null;
  weather_source: 'manual' | 'api' | 'cache' | 'unavailable';
  weather_source_label: string;
  weather_message: string | null;
  generated_at: string;
  needs_weather: boolean;
  outfits: Outfit[];
  missing_parts: string[];
  missing_details: MissingDetail[];
  top_score?: number;
  wardrobe_summary: { total_usable: number; total_all: number };
}

export interface ElementDateEntry {
  id: number | null;
  date: string;
  weekday: string;
  element: ElementCode;
  element_name: string;
  lunar_date: string | null;
  source: SourceKey;
  source_label: string;
  stored: boolean;
  is_official: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface CorrectionItem {
  id: number;
  draft_id: string | null;
  field_name: string;
  suggested_value: unknown;
  corrected_value: unknown;
  filename: string;
  created_at: string;
}

export interface OutfitRecord {
  id: number;
  date: string;
  city: string;
  score: number;
  weather: Weather | null;
  top_outfit: { title: string; scheme_name: string; score: number; items: string[] } | null;
  created_at: string;
}

export interface ColorPickerState {
  mode: 'single' | 'multi';
  title: string;
  selected: string[];
}
