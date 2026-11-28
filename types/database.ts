export type Skill = {
  name: string;
  description?: string;
};

export type WorkExperience = {
  company: string;
  role: string;
  type?: string;
  start?: string;
  end?: string;
  current?: boolean;
  link?: string;
  achievements?: string[];
};

export type Education = {
  school: string;
  degree?: string;
  field?: string;
  start?: string;
  end?: string;
};

export type ExtraWallet = {
  address: string;
  label?: string;
};

export type CustomChain = {
  name: string;
  explorer?: string;
  native?: string;
  rpc?: string;
  lcd?: string;
  chainId?: number;
};

export type Profile = {
  id: string;
  username: string;
  display_name: string | null;
  bio: string | null;
  long_bio: string | null;
  avatar_url: string | null;
  banner_url: string | null;
  open_to_work: boolean;
  wallet_address: string | null;
  extra_wallets?: ExtraWallet[] | null;
  custom_chains?: CustomChain[] | null;
  public_chain_ids?: string[] | null;
  imported_tokens?: { chainId: string; contract: string }[] | null;
  last_wallet_scan_at?: string | null;
  onchain_snapshot?: Record<string, unknown> | null;
  onchain_snapshot_at?: string | null;
  ens_name: string | null;
  x_url: string | null;
  discord_url: string | null;
  telegram_url: string | null;
  github_url: string | null;
  website_url: string | null;
  websites?: { name: string; url: string }[] | null;
  secondary_email: string | null;
  primary_email: string | null;
  show_primary_email: boolean;
  show_secondary_email: boolean;
  location_country: string | null;
  location_region: string | null;
  skills: Skill[] | string[] | null;
  work_experience: WorkExperience[] | null;
  cv_notes?: { personality?: string; superSkill?: string; languages?: string; availability?: string } | null;
  education: Education[] | null;
  is_public: boolean;
  profile_score?: number | null;
  builder_score?: number | null;
  account_status?: string | null;
  deleted_at?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type Collectible = {
  id: string;
  user_id: string;
  title: string;
  collection_name?: string | null;
  chain?: string | null;
  token_id?: string | number | null;
  image_url?: string | null;
  url?: string | null;
  tags?: string[] | null;
  is_visible?: boolean;
  sort_order?: number;
  created_at?: string;
};

export type Writing = {
  id: string;
  user_id: string;
  title: string;
  summary?: string | null;
  url?: string | null;
  platform?: string | null;
  is_visible?: boolean;
  sort_order?: number;
  created_at?: string;
};

export type Trade = {
  id: string;
  user_id: string;
  title: string;
  notes?: string | null;
  pnl?: number | null;
  pair?: string | null;
  is_visible?: boolean;
  sort_order?: number;
  created_at?: string;
};

export type CommunityItem = {
  id: string;
  user_id: string;
  title: string;
  role?: string | null;
  org?: string | null;
  url?: string | null;
  is_visible?: boolean;
  sort_order?: number;
  created_at?: string;
};

export type Airdrop = {
  id: string;
  user_id: string;
  title: string;
  chain?: string | null;
  amount?: string | null;
  url?: string | null;
  is_visible?: boolean;
  sort_order?: number;
  created_at?: string;
};

export type Credential = {
  id: string;
  user_id: string;
  title: string;
  issuer?: string | null;
  url?: string | null;
  image_url?: string | null;
  is_visible?: boolean;
  sort_order?: number;
  created_at?: string;
};
