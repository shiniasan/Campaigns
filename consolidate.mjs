import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rawDir = path.join(__dirname, 'data', 'raw-items');
const invDir = path.join(__dirname, 'app', 'ghosts', 'inventory');
const outputFile = path.join(invDir, 'items.json');

if (!fs.existsSync(invDir)) fs.mkdirSync(invDir, { recursive: true });

function walk(dir) {
  let results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results = results.concat(walk(full));
    else if (entry.isFile() && entry.name.endsWith('.json')) results.push(full);
  }
  return results;
}

const files = walk(rawDir);
console.log(`📂 Найдено файлов: ${files.length}`);

function parsePrice(priceObj) {
  if (!priceObj) return 0;
  if (typeof priceObj === 'string') {
    const m = priceObj.match(/(\d+(?:\.\d+)?)\s*gp/);
    return m ? parseFloat(m[1]) : 0;
  }
  if (priceObj.value && typeof priceObj.value === 'object') return priceObj.value.gp || 0;
  if (typeof priceObj.value === 'number') return priceObj.value;
  return 0;
}

function parseUsage(usage) {
  if (!usage) return null;
  const map = {
    'held-in-one-hand': '1 рука',
    'held-in-two-hands': '2 руки',
    'held-in-both-hands': '2 руки',
    'worn': 'Носимый',
    'held': 'Удерживаемый',
    'affixed': 'Прикреплённый',
  };
  return map[usage] || usage;
}

function parseActivation(activation) {
  if (!activation) return null;
  
  const typeMap = {
    'action': 'действие',
    'reaction': 'реакция',
    'free-action': 'свободное',
    'passive': 'пассивное',
  };
  
  const type = activation.type ? typeMap[activation.type] || activation.type : null;
  const cost = activation.cost || null;
  const condition = activation.condition || null;
  
  let result = null;
  if (type) {
    result = type;
    if (cost) result += ` (${cost})`;
  }
  
  return {
    text: result,
    condition: condition,
    type: type,
    cost: cost
  };
}

const items = [];
let skipped = 0;

for (const file of files) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf-8'));
    if (!data?.name) { skipped++; continue; }

    const rawDesc = data.system?.description?.value || '';
    const cleanDesc = rawDesc
      .replace(/<hr\s*\/?>/gi, '\n---\n')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<p[^>]*>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/@Damage\[(.*?)\]/g, '$1 damage')
      .replace(/@Check\[(.*?)\]/g, 'Check ($1)')
      .replace(/@Template\[(.*?)\]/g, 'Area ($1)')
      .replace(/@UUID\[[^\]]+\]/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();

    const shortDesc = cleanDesc.length > 160 ? cleanDesc.slice(0, 160).trim() + '…' : cleanDesc;

    // Извлекаем данные об уроне (для оружия)
    const damage = data.system?.damage?.value || null;
    const damageType = data.system?.damage?.damageType || null;
    
    // Извлекаем данные об использовании
    const usage = parseUsage(data.system?.usage?.value);
    
    // Извлекаем данные об активации
    const activation = parseActivation(data.system?.activation);

    items.push({
      id: String(data._id || path.basename(file, '.json')).trim(),
      name: data.name.trim(),
      type: data.type,
      level: data.system?.level?.value ?? 0,
      price: parsePrice(data.system?.price),
      bulk: data.system?.bulk?.value ?? 0,
      rarity: data.system?.traits?.rarity || 'common',
      traits: data.system?.traits?.value || [],
      usage: usage,
      damage: damage,
      damageType: damageType,
      activation: activation?.text,
      activationCondition: activation?.condition,
      publication: data.publication?.title || null,
      description: { short: shortDesc, full: cleanDesc }
    });
  } catch (e) {
    console.log(`⚠️ Ошибка в файле ${file}: ${e.message}`);
    skipped++;
  }
}

const seen = new Set();
const unique = items.filter(i => !seen.has(i.id) && seen.add(i.id));

fs.writeFileSync(outputFile, JSON.stringify(unique, null, 2));
console.log(`✅ Готово! Уникальных предметов: ${unique.length} (пропущено: ${skipped})`);
console.log(`📄 Файл: ${outputFile}`);

// Статистика по типам
const typeStats = {};
unique.forEach(item => {
  typeStats[item.type] = (typeStats[item.type] || 0) + 1;
});
console.log('\n📊 Статистика по типам:');
Object.entries(typeStats).forEach(([type, count]) => {
  console.log(`  ${type}: ${count}`);
});