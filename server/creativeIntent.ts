export type CreativeIntentAction =
  | "generate_image"
  | "edit_image"
  | "generate_3d_text"
  | "generate_3d_image"
  | "modify_3d_material"
  | "export_3d"
  | "open_creation_studio"
  | "open_video_studio"
  | "open_audio_studio"
  | "open_game_studio";

export interface CreativeIntentResult {
  matched: boolean;
  action?: CreativeIntentAction;
  prompt?: string;
  targetTab: "images" | "3d" | "creation-studio";
  studioCategory?: "images" | "3d" | "video" | "audio" | "apps" | "games" | "designs";
  stylePreset?: string;
  aspectRatio?: string;
  archetype?: string;
  materialPreset?: string;
  colorHex?: string;
  exportFormat?: "glb" | "gltf" | "obj" | "stl";
  replyHint?: string;
}

const COLOR_HEX_MAP: Record<string, string> = {
  red: "#e11d48",
  crimson: "#be123c",
  blue: "#2563eb",
  "metallic blue": "#1d4ed8",
  cyan: "#06b6d4",
  green: "#16a34a",
  emerald: "#10b981",
  gold: "#d4af37",
  yellow: "#eab308",
  amber: "#f59e0b",
  purple: "#7c3aed",
  violet: "#8b5cf6",
  silver: "#cbd5e1",
  chrome: "#e2e8f0",
  black: "#18181b",
  obsidian: "#0f172a",
  white: "#f8fafc",
  orange: "#ea580c",
  bronze: "#b45309",
  copper: "#c26d3a",
  rose: "#f43f5e",
  pink: "#ec4899",
};

export function infer3DArchetypeFromPrompt(prompt: string): string {
  const p = prompt.toLowerCase();
  if (/\b(phoenix|firebird)\b/.test(p)) return "phoenix";
  if (/\b(eagle|hawk|falcon|bird|owl|raven|crow|griffin)\b/.test(p)) return "eagle";
  if (/\b(wolf|dog|fox|hound|canine)\b/.test(p)) return "wolf";
  if (/\b(dragon|wyvern|dinosaur|rex|beast|monster|creature|tiger|lion|horse|cat)\b/.test(p)) return "dragon";
  if (/\b(angel|celestial|seraph|wings?)\b/.test(p)) return "angel-hologram";
  if (/\b(tank|hover\s*tank|mech\s*tank|battle\s*tank|armored\s*tank)\b/.test(p)) return "mech-tank";
  if (/\b(helicopter|chopper|heli|gunship)\b/.test(p)) return "helicopter";
  if (/\b(drone|quadcopter|uav)\b/.test(p)) return "drone";
  if (/\b(car|sports car|race car|supercar|sedan|suv|truck|vehicle|buggy|coupe)\b/.test(p)) return "car";
  if (/\b(jet|fighter|plane|airplane|spaceship|starship|shuttle|rocket|aircraft)\b/.test(p)) return "spaceship";
  if (/\b(robot|mech|mecha|cyborg|android|golem|bot)\b/.test(p)) return "robot";
  if (/\b(helmet|visor|mask|headgear)\b/.test(p)) return "helmet";
  if (/\b(shield|buckler|aegis)\b/.test(p)) return "shield";
  if (/\b(guitar|bass|instrument)\b/.test(p)) return "guitar";
  if (/\b(character|human|humanoid|hero|warrior|knight|person|avatar|man|woman|girl|boy|anime)\b/.test(p)) return "character";
  if (/\b(sofa|couch|sectional)\b/.test(p)) return "sofa";
  if (/\b(chair|throne|stool|seat|furniture)\b/.test(p)) return "chair";
  if (/\b(table|desk|workbench|coffee table)\b/.test(p)) return "table";
  if (/\b(temple|sanctuary|shrine|pantheon)\b/.test(p)) return "temple";
  if (/\b(castle|citadel|fortress|fort)\b/.test(p)) return "castle";
  if (/\b(house|villa|home|cabin|mansion)\b/.test(p)) return "house";
  if (/\b(building|tower|skyscraper|palace|architecture|city)\b/.test(p)) return "building";
  if (/\b(sword|blade|katana|weapon|axe|hammer|staff)\b/.test(p)) return "sword";
  if (/\b(tree|plant|oak|pine|bonsai|forest|flower)\b/.test(p)) return "tree";
  if (/\b(lamp|lantern|vase|mug|cup|bottle|watch|clock|product|headphone|speaker|camera)\b/.test(p)) return "lamp";
  if (/\b(crystal|gem|diamond|artifact|orb|relic|totem|sculpture)\b/.test(p)) return "crystal";
  return "eagle";
}

function detectMaterialPreset(lower: string): string | undefined {
  if (/\b(metallic\s+blue|anodized\s+blue|blue\s+metal)\b/.test(lower)) return "metallic-blue";
  if (/\b(gold|golden|brushed\s+gold|brass)\b/.test(lower)) return "brushed-gold";
  if (/\b(chrome|mirror|polished\s+metal|silver)\b/.test(lower)) return "chrome";
  if (/\b(carbon\s*fiber|carbon|kevlar)\b/.test(lower)) return "carbon";
  if (/\b(glass|crystal|transparent|sapphire|emerald\s+glass|ice)\b/.test(lower)) return "glass";
  if (/\b(obsidian|dark\s+metal|matte\s+black|stealth)\b/.test(lower)) return "obsidian";
  if (/\b(wood|wooden|oak|walnut|timber)\b/.test(lower)) return "wood";
  if (/\b(clay|ceramic|matte|stone|marble|sculpt)\b/.test(lower)) return "clay";
  if (/\b(neon|cyber|emissive|glowing|holo)\b/.test(lower)) return "cyber-neon";
  if (/\b(copper|bronze|rose\s+gold)\b/.test(lower)) return "bronze";
  if (/\b(metallic|metal|steel|titanium|iron)\b/.test(lower)) return "chrome";
  return undefined;
}

function detectColorHex(lower: string): string | undefined {
  for (const [name, hex] of Object.entries(COLOR_HEX_MAP)) {
    if (lower.includes(name)) return hex;
  }
  return undefined;
}

function detectStylePreset(lower: string): string | undefined {
  if (/\b(cinematic|movie|film still|dramatic)\b/.test(lower)) return "cinematic";
  if (/\b(photorealistic|dslr|realistic photo|portrait photo)\b/.test(lower)) return "photorealistic";
  if (/\b(anime|manga|cel.?shaded)\b/.test(lower)) return "anime";
  if (/\b(logo|icon|badge|emblem|brand mark)\b/.test(lower)) return "logo";
  if (/\b(poster|flyer|cover art|banner)\b/.test(lower)) return "poster";
  if (/\b(product photography|product shot|commercial)\b/.test(lower)) return "product";
  if (/\b(futuristic|sci.?fi|cyberpunk|neon city)\b/.test(lower)) return "futuristic";
  if (/\b(fantasy|magical|mythic|dragon world)\b/.test(lower)) return "fantasy";
  if (/\b(architecture|building|skyscraper|interior|room)\b/.test(lower)) {
    return lower.includes("interior") || lower.includes("room") ? "interior" : "architecture";
  }
  if (/\b(character|warrior|hero)\b/.test(lower)) return "character";
  return undefined;
}

function detectAspectRatio(lower: string): string | undefined {
  if (/\b(16:9|widescreen|landscape|banner|youtube)\b/.test(lower)) return "16:9";
  if (/\b(9:16|vertical|story|reel|mobile wallpaper|portrait)\b/.test(lower)) return "9:16";
  if (/\b(4:3)\b/.test(lower)) return "4:3";
  if (/\b(3:4)\b/.test(lower)) return "3:4";
  if (/\b(21:9|ultrawide)\b/.test(lower)) return "21:9";
  return undefined;
}

export function detectCreativeIntent(rawText: string, hasImageAttachment = false): CreativeIntentResult {
  const text = (rawText || "").trim();
  const lower = text.toLowerCase();
  if (!text) return { matched: false, targetTab: "images" };

  // 0. Open Creation Studio directly
  if (/\b(?:open|launch|show|go\s+to)\b.*\bcreation\s*studio\b/.test(lower)) {
    return {
      matched: true,
      action: "open_creation_studio",
      targetTab: "creation-studio",
      studioCategory: "images",
      replyHint: "Opening AETHER Creation Studio.",
    };
  }

  // 1. Export 3D model
  const exportMatch = lower.match(/\b(?:export|download|save)\b.*\b(glb|gltf|obj|stl|fbx)\b/);
  if (exportMatch) {
    const rawFmt = exportMatch[1];
    const fmt = rawFmt === "fbx" ? "glb" : (rawFmt as "glb" | "gltf" | "obj" | "stl");
    return {
      matched: true,
      action: "export_3d",
      targetTab: "3d",
      exportFormat: fmt,
      replyHint:
        rawFmt === "fbx"
          ? "FBX export requires an external converter (e.g., Blender). Opening 3D Creation with GLB export ready."
          : `Opening 3D Creation to export your active 3D model as .${fmt.toUpperCase()}.`,
    };
  }

  // 2. Modify 3D material / color
  if (
    /\b(change|switch|set|make|update|turn)\b.*\b(material|texture|finish|surface|metallic|matte|glossy|glass|gold|chrome|wood|wireframe)\b/.test(
      lower
    )
  ) {
    const materialPreset = detectMaterialPreset(lower);
    const colorHex = detectColorHex(lower);
    return {
      matched: true,
      action: "modify_3d_material",
      targetTab: "3d",
      materialPreset: materialPreset || "metallic-blue",
      colorHex,
      prompt: text,
      replyHint: `Updated 3D material direction to ${materialPreset || "custom PBR"}${colorHex ? ` (${colorHex})` : ""}.`,
    };
  }

  // 3. Video creation requests -> honest provider requirement status in Creation Studio
  if (
    /\b(create|generate|make|build|render|animate)\b.*\b(video|clip|movie|animation\s+video|reel)\b/.test(
      lower
    ) ||
    /\b(image|photo|picture|this)\b.*\b(?:to|into)\b.*\bvideo\b/.test(lower)
  ) {
    return {
      matched: true,
      action: "open_video_studio",
      targetTab: "creation-studio",
      studioCategory: "video",
      prompt: text,
      replyHint:
        "Video generation requires connecting an external video provider (such as Veo, Runway, or Luma). Opening Video in Creation Studio with status details.",
    };
  }

  // 4. Turn this image into a 3D model (Image-to-3D)
  if (
    /\b(turn|convert|make|transform)\b.*\b(image|photo|picture|pic|this)\b.*\b(3d|model|mesh|glb)\b/.test(
      lower
    ) ||
    (hasImageAttachment && /\b(3d|mesh|model|extrude|sculpt)\b/.test(lower))
  ) {
    return {
      matched: true,
      action: "generate_3d_image",
      targetTab: "3d",
      prompt: text,
      archetype: infer3DArchetypeFromPrompt(text),
      materialPreset: detectMaterialPreset(lower),
      colorHex: detectColorHex(lower),
      replyHint: "Opening 3D Creation in Image-to-3D mode to build a textured 3D mesh.",
    };
  }

  // 5. Text-to-3D asset generation (do NOT hijack IDE "3d game racing app" builds,
  //    but DO route "create a 3D game character" / "3D game asset" directly to 3D Studio!)
  const is3DGameOrSceneIde =
    /\b(racing\s+game|three\.?js\s+project|playable\s+game|game\s+app|ide)\b/.test(lower) ||
    (/\b3d\s+game\b/.test(lower) && !/\b(character|asset|model|prop|weapon|sword|avatar|enemy|creature|hero)\b/.test(lower));
  if (
    !is3DGameOrSceneIde &&
    /\b(create|generate|make|build|design|sculpt|render|model)\b.*\b(3d|3-d|glb|gltf|obj|stl|mesh)\b/.test(lower)
  ) {
    const archetype = infer3DArchetypeFromPrompt(text);
    return {
      matched: true,
      action: "generate_3d_text",
      targetTab: "3d",
      prompt: text,
      archetype,
      materialPreset: detectMaterialPreset(lower),
      colorHex: detectColorHex(lower),
      replyHint: `Opening AETHER 3D Creation to generate a parametric PBR ${archetype} 3D asset with real GLB/GLTF/OBJ/STL export.`,
    };
  }

  // 6. Audio / voice synthesis requests
  if (
    /\b(generate|create|synthesize|record|make)\b.*\b(voiceover|voice\s+clip|narration|tts|spoken\s+audio|speech\s+audio)\b/.test(
      lower
    )
  ) {
    return {
      matched: true,
      action: "open_audio_studio",
      targetTab: "creation-studio",
      studioCategory: "audio",
      prompt: text,
      replyHint: "Opening Audio & Voice in Creation Studio.",
    };
  }

  // 7. Image editing
  if (
    /\b(edit|remove background|replace background|upscale|enhance|restore|outpaint|expand|make this photo|change cloth|change lighting|inpaint)\b/.test(
      lower
    ) &&
    (hasImageAttachment || /\b(photo|image|picture|pic|background|this)\b/.test(lower))
  ) {
    return {
      matched: true,
      action: "edit_image",
      targetTab: "images",
      prompt: text,
      stylePreset: detectStylePreset(lower),
      aspectRatio: detectAspectRatio(lower),
      replyHint: "Opening Image Creation in Edit mode with your instruction.",
    };
  }

  // 8. Image generation (includes anime characters, portraits, wallpapers, logos, etc.)
  if (
    /\b(create|generate|draw|paint|design|render|make)\b.*\b(image|picture|photo|illustration|poster|logo|icon|artwork|wallpaper|portrait|character|avatar|anime|concept art)\b/.test(
      lower
    ) &&
    !/\b(3d|game\s+app|website|web\s*app|ide)\b/.test(lower)
  ) {
    return {
      matched: true,
      action: "generate_image",
      targetTab: "images",
      prompt: text,
      stylePreset: detectStylePreset(lower),
      aspectRatio: detectAspectRatio(lower),
      replyHint: "Opening Image Creation with your prompt ready.",
    };
  }

  return { matched: false, targetTab: "images" };
}
