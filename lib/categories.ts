export interface ExpenseCategory {
  id: string;
  label: string;
  icon: string;
  color: string;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  { id: 'general', label: 'General', icon: 'receipt-outline', color: '#94A3B8' },
  { id: 'food', label: 'Food & Drink', icon: 'restaurant-outline', color: '#FB923C' },
  { id: 'groceries', label: 'Groceries', icon: 'cart-outline', color: '#4ADE80' },
  { id: 'transport', label: 'Transport', icon: 'car-outline', color: '#60A5FA' },
  { id: 'travel', label: 'Travel', icon: 'airplane-outline', color: '#A78BFA' },
  { id: 'home', label: 'Rent & Home', icon: 'home-outline', color: '#1CC29F' },
  { id: 'utilities', label: 'Utilities', icon: 'flash-outline', color: '#FACC15' },
  { id: 'entertainment', label: 'Entertainment', icon: 'film-outline', color: '#F472B6' },
  { id: 'shopping', label: 'Shopping', icon: 'bag-handle-outline', color: '#C084FC' },
  { id: 'health', label: 'Health', icon: 'medkit-outline', color: '#F87171' },
];

export const GROUP_TYPES = [
  { id: 'trip', label: 'Trip', icon: 'airplane-outline' },
  { id: 'home', label: 'Home', icon: 'home-outline' },
  { id: 'couple', label: 'Couple', icon: 'heart-outline' },
  { id: 'other', label: 'Other', icon: 'people-outline' },
] as const;

export function getCategory(id: string): ExpenseCategory {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) ?? EXPENSE_CATEGORIES[0];
}

// Weighted offline keyword rules for instant zero-dependency auto-categorization.
const CATEGORY_RULES: { id: string; strong: string[]; weak: string[] }[] = [
  {
    id: 'groceries',
    strong: [
      'grocery', 'groceries', 'supermarket', 'blinkit', 'zepto', 'instamart',
      'bigbasket', 'dmart', 'costco', 'walmart', 'trader joe', 'whole foods',
      'vegetable', 'vegetables', 'veggies', 'fruits', 'milk', 'dairy', 'bread',
      'eggs', 'paneer', 'rice', 'ration', 'kirana', 'instacart',
    ],
    weak: ['store', 'market', 'mart', 'fresh'],
  },
  {
    id: 'food',
    strong: [
      'dinner', 'lunch', 'breakfast', 'brunch', 'coffee', 'cafe', 'tea', 'chai',
      'swiggy', 'zomato', 'ubereats', 'doordash', 'restaurant', 'pizza', 'burger',
      'sushi', 'biryani', 'dosa', 'pasta', 'noodles', 'sandwich', 'bakery',
      'dessert', 'ice cream', 'cake', 'snacks', 'drinks', 'beer', 'wine',
      'cocktail', 'bar', 'pub', 'starbucks', 'third wave', 'mcdonald', 'kfc',
      'domino', 'subway', 'taco', 'meal', 'buffet', 'seafood', 'thali', 'maggi',
    ],
    weak: ['food', 'eat', 'bite', 'treat', 'kitchen', 'table'],
  },
  {
    id: 'transport',
    strong: [
      'uber', 'ola', 'lyft', 'rapido', 'namma yatri', 'auto', 'rickshaw',
      'cab', 'taxi', 'metro', 'bus', 'train', 'subway', 'tram', 'ferry',
      'fuel', 'petrol', 'diesel', 'gas', 'ev charge', 'parking', 'toll',
      'fastag', 'scooter', 'bike', 'rental car', 'car wash', 'service center',
      'mechanic', 'tyre', 'tire',
    ],
    weak: ['ride', 'commute', 'drop', 'pickup', 'drive', 'car'],
  },
  {
    id: 'travel',
    strong: [
      'flight', 'flights', 'airline', 'airfare', 'indigo', 'air india', 'vistara',
      'akasa', 'spicejet', 'emirates', 'lufthansa', 'delta', 'hotel', 'airbnb',
      'hostel', 'resort', 'villa', 'homestay', 'oyo', 'booking', 'makemytrip',
      'goibibo', 'cleartrip', 'expedia', 'agoda', 'visa', 'passport', 'luggage',
      'baggage', 'irctc', 'railway', 'sightseeing', 'tour', 'vacation', 'trip',
    ],
    weak: ['stay', 'night', 'nights', 'airport', 'ticket', 'tickets', 'beach', 'mountain'],
  },
  {
    id: 'home',
    strong: [
      'rent', 'lease', 'deposit', 'maintenance', 'society', 'hoa', 'furniture',
      'ikea', 'mattress', 'sofa', 'table', 'chair', 'bed', 'curtain', 'maid',
      'cook', 'housekeeping', 'cleaner', 'cleaning', 'laundry', 'dry clean',
      'plumber', 'electrician', 'carpenter', 'repair', 'paint', 'pest control',
      'broker', 'brokerage', 'moving', 'packers', 'ro filter', 'aquaguard',
    ],
    weak: ['flat', 'apartment', 'room', 'house', 'home', 'bhk'],
  },
  {
    id: 'utilities',
    strong: [
      'electricity', 'electric', 'power bill', 'water bill', 'gas bill',
      'cylinder', 'lpg', 'wifi', 'wi-fi', 'broadband', 'fiber', 'internet',
      'jio', 'airtel', 'act fibernet', 'vodafone', 'vi recharge', 'recharge',
      'mobile bill', 'phone bill', 'postpaid', 'prepaid', 'dth', 'tata play',
      'trash', 'garbage', 'sewage', 'heating', 'bescom', 'msedcl',
    ],
    weak: ['bill', 'utility', 'utilities', 'plan', 'data'],
  },
  {
    id: 'entertainment',
    strong: [
      'movie', 'movies', 'cinema', 'pvr', 'inox', 'bookmyshow', 'imax',
      'netflix', 'prime video', 'hotstar', 'disney', 'spotify', 'youtube',
      'apple music', 'hulu', 'max', 'concert', 'gig', 'festival', 'club',
      'bowling', 'arcade', 'karaoke', 'game', 'games', 'steam', 'playstation',
      'ps5', 'xbox', 'nintendo', 'match', 'stadium', 'cricket', 'football',
      'parasailing', 'kayak', 'diving', 'safari', 'museum', 'zoo', 'park',
      'event', 'show', 'standup', 'comedy', 'party', 'badminton', 'turf',
    ],
    weak: ['subscription', 'pass', 'fun', 'play', 'night out'],
  },
  {
    id: 'shopping',
    strong: [
      'amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'nykaa', 'zara',
      'h&m', 'uniqlo', 'nike', 'adidas', 'puma', 'apple', 'iphone', 'laptop',
      'headphones', 'charger', 'cable', 'electronics', 'clothes', 'clothing',
      'shirt', 'jeans', 'dress', 'jacket', 'shoes', 'sneakers', 'bag', 'watch',
      'gift', 'present', 'perfume', 'cosmetics', 'skincare', 'mall', 'decathlon',
    ],
    weak: ['order', 'buy', 'bought', 'shop', 'shopping', 'haul'],
  },
  {
    id: 'health',
    strong: [
      'pharmacy', 'medicine', 'medicines', 'meds', 'apollo', 'pharmeasy',
      '1mg', 'netmeds', 'medplus', 'doctor', 'clinic', 'hospital', 'dentist',
      'dental', 'checkup', 'lab', 'blood test', 'scan', 'xray', 'mri',
      'therapy', 'physio', 'gym', 'fitness', 'cult', 'cultfit', 'yoga',
      'protein', 'supplement', 'vitamins', 'glasses', 'optical', 'lenskart',
      'insurance', 'ambulance', 'first aid', 'vaccine',
    ],
    weak: ['health', 'medical', 'care', 'test'],
  },
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Predict the best expense category from a short expense title offline.
 * Returns `'general'` when no strong match is found.
 */
export function autoCategorizeExpense(title: string): string {
  const normalized = title.toLowerCase().trim();
  if (!normalized) return 'general';

  let bestId = 'general';
  let bestScore = 0;

  for (const rule of CATEGORY_RULES) {
    let score = 0;
    for (const kw of rule.strong) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}($|[^a-z0-9])`);
      if (re.test(normalized)) {
        score += 3 + (kw.includes(' ') ? 1 : 0);
      }
    }
    for (const kw of rule.weak) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(kw)}($|[^a-z0-9])`);
      if (re.test(normalized)) {
        score += 1;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = rule.id;
    }
  }

  return bestId;
}
