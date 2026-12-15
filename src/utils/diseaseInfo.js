// Static, per-condition reference data.
//
// IMPORTANT: none of this is model output. The classifier returns a single
// label plus a confidence score, nothing more. Symptom chips, severity and
// treatment text are curated horticultural reference data keyed by that label.
// Keep it that way — presenting them as model-derived would overstate what the
// system actually does.

export const TARGET_SPECIES = 'Vanda sanderiana';

export const SEVERITY_LEVELS = {
  1: { label: 'Low', color: '#43a047' },
  2: { label: 'Mild', color: '#7cb342' },
  3: { label: 'Moderate', color: '#ef6c00' },
  4: { label: 'Severe', color: '#c62828' },
};

export const DISEASE_INFO = {
  anthracnose: {
    displayName: 'Anthracnose',
    status: 'Diseased',
    isHealthy: false,
    tags: ['Sunken dark lesions', 'Fungal'],
    severity: 3,
    treatment:
      'Remove and destroy affected leaf tissue with a sterilised blade. Apply a broad-spectrum fungicide every 7-10 days until lesions stop spreading.',
    prevention:
      'Avoid overhead watering and wetting the foliage. Improve air circulation and remove plant debris that can harbour spores.',
  },

  bacterial_soft_rot: {
    displayName: 'Bacterial Soft Rot',
    status: 'Diseased',
    isHealthy: false,
    tags: ['Mushy tissue', 'Rapid spread', 'Foul odour'],
    severity: 4,
    treatment:
      'Isolate immediately — this can kill the plant within days. Cut away all affected tissue with a sterilised blade.',
    prevention:
      'Keep the crown dry and avoid water pooling in new growth. Discard severely affected plants to protect the collection.',
  },

  blackrot: {
    displayName: 'Black Rot',
    status: 'Diseased',
    isHealthy: false,
    tags: ['Black water-soaked lesions', 'Spreads to roots/crown'],
    severity: 4,
    treatment:
      'Isolate the plant. Cut away all blackened tissue well into healthy growth with a sterilised blade and treat cuts with a fungicide labelled for Pythium/Phytophthora.',
    prevention:
      'Improve drainage and avoid waterlogged media. Sterilise tools between plants and avoid overhead watering during cool, wet weather.',
  },

  leaf_spot: {
    displayName: 'Leaf Spot',
    status: 'Diseased',
    isHealthy: false,
    tags: ['Discrete necrotic spots', 'Yellow halo'],
    severity: 2,
    treatment:
      'Remove affected leaves and apply a fungicide or bactericide appropriate to the spot pattern observed.',
    prevention:
      'Avoid wetting foliage when watering and space plants to improve airflow between leaves.',
  },

  sunburn: {
    displayName: 'Sunburn',
    status: 'Stressed',
    isHealthy: false,
    tags: ['Bleached/brown patches', 'Usually abiotic'],
    severity: 1,
    treatment:
      'Move the plant out of direct sun immediately. Trim away severely scorched tissue only if it has turned papery or dead.',
    prevention:
      'Provide shade cloth or filtered light and avoid sudden moves from low to high light, especially around midday sun.',
  },

  healthy: {
    displayName: 'Healthy',
    status: 'Healthy',
    isHealthy: true,
    tags: ['No visible symptoms'],
    severity: 0,
    treatment: 'No treatment needed.',
    prevention:
      'Maintain current watering and light. Check the undersides of leaves monthly for early symptoms.',
  },

  not_orchid: {
    displayName: 'Not an orchid',
    status: 'Unrecognised',
    isHealthy: false,
    tags: [],
    severity: 0,
    treatment: '',
    prevention: '',
  },
};