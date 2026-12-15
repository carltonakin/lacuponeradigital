export const starterCatalogSource = 'lacuponera-starter-v1';
export const catalogImage = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=85`;

export const starterCategories = [
  ['home', 'Home & living', 'photo-1600210492486-724fe5c67fb0'],
  ['fashion', 'Fashion', 'photo-1483985988355-763728e1935b'],
  ['accessories', 'Accessories', 'photo-1548036328-c9fa89d128fa'],
  ['beauty', 'Beauty & wellness', 'photo-1608571423902-eed4a5ad8108'],
  ['electronics', 'Electronics', 'photo-1505740420928-5e560c06d30e'],
  ['outdoors', 'Outdoors', 'photo-1464822759023-fed622ff2c3b']
] as const;

export const starterStores = [
  {
    email: 'studio@lacuponera-digital.test', name: 'Form & Field', slug: 'form-and-field', category: 'home',
    description: 'Thoughtful objects for everyday spaces. Small-batch ceramics, natural textures, and things made to last.',
    descriptionEs: 'Objetos bien pensados para espacios cotidianos. Cerámica en pequeñas series, texturas naturales y piezas hechas para durar.',
    accent: '#475b42', image: catalogImage('photo-1600210492486-724fe5c67fb0')
  },
  {
    email: 'everyday@lacuponera-digital.test', name: 'Everyday Studio', slug: 'everyday-studio', category: 'accessories',
    description: 'The less-is-more essentials. Considered accessories and everyday pieces that go everywhere with you.',
    descriptionEs: 'Lo esencial, sin excesos. Accesorios y piezas de uso diario que te acompañan a todas partes.',
    accent: '#a66349', image: catalogImage('photo-1441986300917-64674bd600d8')
  },
  {
    email: 'botanica@lacuponera-digital.test', name: 'Botanica', slug: 'botanica', category: 'beauty',
    description: 'A little ritual. A slower moment. Botanical care crafted with nature in mind.',
    descriptionEs: 'Un pequeño ritual para bajar el ritmo. Cuidado botánico inspirado en la naturaleza.',
    accent: '#6e7651', image: catalogImage('photo-1608571423902-eed4a5ad8108')
  }
] as const;

const products = [
  ['form-and-field','Sculptural ceramic vase','Jarrón escultórico de cerámica','home','38.00','48.00','photo-1578500494198-246f612d3b3d','Natural / Medium','Natural / Mediano'],
  ['everyday-studio','The everyday canvas tote','Bolso de lona para todos los días','accessories','32.00','40.00','photo-1544816155-12df9643f363','Sand','Arena'],
  ['form-and-field','Linen cushion cover','Funda de cojín de lino','home','28.00','','photo-1584100936595-c0654b55a2e2','Oat / 45 cm','Avena / 45 cm'],
  ['botanica','Botanical body oil','Aceite corporal botánico','beauty','26.00','','photo-1608571423902-eed4a5ad8108','Cedar & citrus / 100 ml','Cedro y cítricos / 100 ml'],
  ['everyday-studio','Studio wireless headphones','Auriculares inalámbricos Studio','electronics','89.00','110.00','photo-1505740420928-5e560c06d30e','Warm white','Blanco cálido'],
  ['everyday-studio','Classic leather crossbody','Bolso bandolera clásico de cuero','accessories','74.00','','photo-1548036328-c9fa89d128fa','Cognac','Coñac'],
  ['form-and-field','Slow morning stoneware mug','Taza de gres para mañanas tranquilas','home','22.00','','photo-1514228742587-6b1558fcca3d','Speckled cream','Crema moteada'],
  ['botanica','Sunday ritual candle','Vela de ritual dominical','beauty','34.00','42.00','photo-1603006905003-be475563bc59','Sandalwood / 220 g','Sándalo / 220 g'],
  ['everyday-studio','Relaxed cotton shirt','Camisa de algodón de corte holgado','fashion','56.00','','photo-1596755094514-f87e34085b2c','White / M','Blanco / M'],
  ['form-and-field','Natural woven basket','Cesta tejida natural','home','46.00','','flagged/photo-1568051263459-4615cc08a864','Natural / Large','Natural / Grande'],
  ['everyday-studio','Weekend trail backpack','Mochila de senderismo de fin de semana','outdoors','68.00','85.00','photo-1553062407-98eeb64c6a62','Olive','Verde oliva'],
  ['botanica','Daily mineral sunscreen','Protector solar mineral de uso diario','beauty','24.00','','photo-1556229010-6c3f2c9ca5f8','SPF 30 / 50 ml','FPS 30 / 50 ml']
] as const;

export const starterProducts = products.map(([store, name, nameEs, category, price, regularPrice, image, label, labelEs], index) => ({
  store, name, nameEs, category, price, regularPrice: regularPrice || null, image: catalogImage(image), label, labelEs,
  number: String(index + 1).padStart(3, '0'),
  stock: index === products.length - 1 ? 0 : 20,
  description: `${name} brings thoughtful design and considered details to the things you use most. Selected for its quality, simplicity, and lasting appeal.`,
  descriptionEs: `${nameEs} combina diseño cuidado y detalles prácticos para el día a día. Una selección por su calidad, sencillez y atractivo duradero.`
}));

export function starterProductData(product: typeof starterProducts[number], sku: string, preview: boolean) {
  return {
    processingTime: '1–3 business days',
    returnPolicy: 'Return unused items within 30 days of delivery.',
    ...(preview ? {catalogPreview: true} : {demo: true}),
    translations: {
      es: {
        name: product.nameEs, description: product.descriptionEs,
        processingTime: 'De 1 a 3 días hábiles', returnPolicy: 'Devuelve los artículos sin usar dentro de los 30 días posteriores a la entrega.',
        variantLabels: {[sku]: product.labelEs}
      }
    }
  };
}
