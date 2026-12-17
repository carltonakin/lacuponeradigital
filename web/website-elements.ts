export type TemplateElement = {id: string; label: string; fields: {id: string; source: string}[]; image?: string; href?: string};
export type TemplateSection = {id: string; page: string; path: string; label: string; elements: TemplateElement[]};

export const templateSections: TemplateSection[] = [
  {...{"page":"Other pages","path":"/missing-page","id":"App-template","label":"Page states"}, elements: [
    {id:"App-div-loading","label":"Getting things ready…","fields":[{id:"text","source":"Getting things ready…"}]},
    {id:"App-Empty","label":"We couldn’t find that page","fields":[{id:"title","source":"We couldn’t find that page"}]},
    {id:"App-Link-btn","label":"Back to Lacuponera Digital","fields":[{id:"text","source":"Back to Lacuponera Digital"}],"href":"/"},
    {id:"App-button","label":"Dismiss message","fields":[{id:"aria-label","source":"Dismiss message"}]}
  ]},
  {...{"page":"Other pages","path":"/missing-page","id":"App-page","label":"page"}, elements: [
    {id:"App-button-btn","label":"Reconnect","fields":[{id:"text","source":"Reconnect"}]}
  ]},
  {...{"page":"Shared","path":"/","id":"BrandLogo-template","label":"Brand wordmark"}, elements: [
    {id:"BrandLogo-Link-brand-logo","label":"Lacuponera Digital home","fields":[{id:"aria-label","source":"Lacuponera Digital home"}],"href":"/"},
    {id:"BrandLogo-span","label":"Lacuponera","fields":[{id:"text","source":"Lacuponera"}]},
    {id:"BrandLogo-small","label":"Digital","fields":[{id:"text","source":"Digital"}]}
  ]},
  {...{"page":"Shared","path":"/account","id":"SignedInAccount-template","label":"SignedInAccount"}, elements: [
    {id:"SignedInAccount-Link","label":"Link","fields":[],"href":"/account"},
    {id:"SignedInAccount-span","label":"Signed in as {0}","fields":[{id:"text","source":"Signed in as {0}"}]}
  ]},
  {...{"page":"Shared","path":"/","id":"Header-template","label":"Header"}, elements: [
    {id:"Header-a-skip","label":"Skip to content","fields":[{id:"text","source":"Skip to content"}]}
  ]},
  {...{"page":"Shared","path":"/","id":"Header-announcement","label":"announcement"}, elements: [
    {id:"Header-span","label":"Good finds, a little extra joy.","fields":[{id:"text","source":"Good finds, a little extra joy."}]},
    {id:"Header-strong","label":"Take 10% off with WELCOME10","fields":[{id:"text","source":"Take 10% off with WELCOME10"}]},
    {id:"Header-Link","label":"Find your next favorite","fields":[{id:"text","source":"Find your next favorite"}],"href":"/shop"}
  ]},
  {...{"page":"Shared","path":"/","id":"Header-header","label":"header"}, elements: [

  ]},
  {...{"page":"Shared","path":"/","id":"Header-header-main","label":"header main"}, elements: [
    {id:"Header-input","label":"Search products and stores","fields":[{id:"aria-label","source":"Search products and stores"},{id:"placeholder","source":"Search for a little bit of everything…"}]},
    {id:"Header-button","label":"Search","fields":[{id:"aria-label","source":"Search"}]}
  ]},
  {...{"page":"Shared","path":"/","id":"Header-header-actions","label":"header actions"}, elements: [
    {id:"Header-Link-sell-link","label":"Start selling","fields":[{id:"text","source":"Start selling"}],"href":"/sell"},
    {id:"Header-Link-2","label":"My account","fields":[{id:"aria-label","source":"My account"}],"href":"/account"},
    {id:"Header-Link-3","label":"Wishlist, {0} items","fields":[{id:"aria-label","source":"Wishlist, {0} items"}],"href":"/wishlist"},
    {id:"Header-Link-bag-link","label":"Shopping bag, {0} items","fields":[{id:"aria-label","source":"Shopping bag, {0} items"}],"href":"/cart"},
    {id:"Header-button-mobile-menu","label":"Toggle categories","fields":[{id:"aria-label","source":"Toggle categories"}]}
  ]},
  {...{"page":"Shared","path":"/","id":"Header-nav","label":"nav"}, elements: [
    {id:"Header-nav-nav","label":"Shopping categories","fields":[{id:"aria-label","source":"Shopping categories"}]},
    {id:"Header-Link-all-categories","label":"All categories","fields":[{id:"text","source":"All categories"}],"href":"/shop"},
    {id:"Header-Link-4","label":"New arrivals","fields":[{id:"text","source":"New arrivals"}],"href":"/shop?sort=new"},
    {id:"Header-Link-vendors","label":"Vendors","fields":[{id:"text","source":"Vendors"}],"href":"/stores"},
    {id:"Header-Link-nav-highlight","label":"The good finds","fields":[{id:"text","source":"The good finds"}],"href":"/shop?sort=price-low"}
  ]},
  {...{"page":"Shared","path":"/","id":"Footer-footer","label":"footer"}, elements: [

  ]},
  {...{"page":"Shared","path":"/","id":"Footer-footer-main","label":"footer main"}, elements: [
    {id:"Footer-p","label":"A world of good finds.","fields":[{id:"text","source":"A world of good finds."},{id:"text-1","source":"A community of great stores."}]},
    {id:"Footer-div-social-word","label":"Thoughtfully chosen. Independently made.","fields":[{id:"text","source":"Thoughtfully chosen. Independently made."}]},
    {id:"Footer-h4","label":"Explore","fields":[{id:"text","source":"Explore"}]},
    {id:"Footer-Link","label":"Shop all","fields":[{id:"text","source":"Shop all"}],"href":"/shop"},
    {id:"Footer-Link-2","label":"New arrivals","fields":[{id:"text","source":"New arrivals"}],"href":"/shop?sort=new"},
    {id:"Footer-Link-3","label":"Home & living","fields":[{id:"text","source":"Home & living"}],"href":"/shop?category=home"},
    {id:"Footer-Link-4","label":"Your wishlist","fields":[{id:"text","source":"Your wishlist"}],"href":"/wishlist"},
    {id:"Footer-h4-2","label":"Here to help","fields":[{id:"text","source":"Here to help"}]},
    {id:"Footer-Link-5","label":"Help & support","fields":[{id:"text","source":"Help & support"}],"href":"/support"},
    {id:"Footer-Link-6","label":"Your orders","fields":[{id:"text","source":"Your orders"}],"href":"/account"},
    {id:"Footer-Link-7","label":"Shipping & returns","fields":[{id:"text","source":"Shipping & returns"}],"href":"/policies"},
    {id:"Footer-Link-8","label":"Privacy & terms","fields":[{id:"text","source":"Privacy & terms"}],"href":"/policies"},
    {id:"Footer-h4-3","label":"Grow with us","fields":[{id:"text","source":"Grow with us"}]},
    {id:"Footer-Link-9","label":"Become a seller","fields":[{id:"text","source":"Become a seller"}],"href":"/sell"},
    {id:"Footer-Link-10","label":"Seller workspace","fields":[{id:"text","source":"Seller workspace"}],"href":"/vendor"},
    {id:"Footer-Link-11","label":"Our story","fields":[{id:"text","source":"Our story"}],"href":"/about"},
    {id:"Footer-Link-12","label":"Host workspace","fields":[{id:"text","source":"Host workspace"}],"href":"/admin"}
  ]},
  {...{"page":"Shared","path":"/","id":"Footer-footer-bottom","label":"footer bottom"}, elements: [
    {id:"Footer-label-checkbox","label":"Allow anonymous shopping analytics","fields":[{id:"text","source":"Allow anonymous shopping analytics"}]},
    {id:"Footer-span","label":"Lacuponera Digital. Good things, all together.","fields":[{id:"text","source":"Lacuponera Digital. Good things, all together."}]},
    {id:"Footer-span-2","label":"{0} · USD","fields":[{id:"text","source":"{0} · USD"},{id:"text-1","source":"Secure checkout"}]}
  ]},
  {...{"page":"Home","path":"/","id":"Home-template","label":"Home"}, elements: [
    {id:"Home-span","label":"INDEPENDENT STORES. EVERYDAY DISCOVERIES.","fields":[{id:"text","source":"INDEPENDENT STORES. EVERYDAY DISCOVERIES."}]},
    {id:"Home-span-2","label":"Find something that feels like you","fields":[{id:"text","source":"Find something that feels like you"}]},
    {id:"Home-span-3","label":"Independent stores, all in one place","fields":[{id:"text","source":"Independent stores, all in one place"}]},
    {id:"Home-span-4","label":"Thoughtful finds from approved sellers","fields":[{id:"text","source":"Thoughtful finds from approved sellers"}]},
    {id:"Home-span-5","label":"Delivery options from every store","fields":[{id:"text","source":"Delivery options from every store"}]},
    {id:"Home-span-6","label":"Small businesses. Big possibilities.","fields":[{id:"text","source":"Small businesses. Big possibilities."}]},
    {id:"Home-img-7","label":"img","fields":[],"image":""}
  ]},
  {...{"page":"Home","path":"/","id":"Home-section","label":"section"}, elements: [
    {id:"Home-img","label":"A thoughtfully styled living room with natural textures and warm light","fields":[{id:"alt","source":"A thoughtfully styled living room with natural textures and warm light"}],"image":"https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=90"},
    {id:"Home-div-eyebrow","label":"A LITTLE DISCOVERY GOES A LONG WAY","fields":[{id:"text","source":"A LITTLE DISCOVERY GOES A LONG WAY"}]},
    {id:"Home-h1","label":"Discover great stores.","fields":[{id:"text","source":"Discover great stores."},{id:"text-1","source":"Shop everything"},{id:"text-2","source":"in one place."}]},
    {id:"Home-p","label":"From everyday essentials to unexpected favorites.","fields":[{id:"text","source":"From everyday essentials to unexpected favorites."},{id:"text-1","source":"Good things from stores you’ll love."}]},
    {id:"Home-Link-btn","label":"Explore the marketplace","fields":[{id:"text","source":"Explore the marketplace"}],"href":"/shop"},
    {id:"Home-div-hero-foot","label":"Curated finds. Independent minds.","fields":[{id:"text","source":"Curated finds. Independent minds."}]},
    {id:"Home-span-hero-caption","label":"MADE FOR EVERYDAY LIVING","fields":[{id:"text","source":"MADE FOR EVERYDAY LIVING"}]},
    {id:"Home-Link-promo","label":"promo","fields":[],"href":"/shop?category=home"},
    {id:"Home-img-2","label":"Natural materials and considered home furnishings","fields":[{id:"alt","source":"Natural materials and considered home furnishings"}],"image":"https://images.unsplash.com/photo-1600210492493-0946911123ea?auto=format&fit=crop&w=650&q=85"},
    {id:"Home-span-eyebrow","label":"THE SLOW LIVING EDIT","fields":[{id:"text","source":"THE SLOW LIVING EDIT"}]},
    {id:"Home-h2","label":"Make room","fields":[{id:"text","source":"Make room"},{id:"text-1","source":"for beautiful."}]},
    {id:"Home-span-text-link","label":"Shop home & living","fields":[{id:"text","source":"Shop home & living"}]},
    {id:"Home-Link-promo-2","label":"promo","fields":[],"href":"/shop?category=accessories"},
    {id:"Home-img-3","label":"A timeless leather handbag","fields":[{id:"alt","source":"A timeless leather handbag"}],"image":"https://images.unsplash.com/photo-1548036328-c9fa89d128fa?auto=format&fit=crop&w=600&q=85"},
    {id:"Home-span-eyebrow-2","label":"SMALL DETAILS, BIG FEELING","fields":[{id:"text","source":"SMALL DETAILS, BIG FEELING"}]},
    {id:"Home-h2-2","label":"Your everyday.","fields":[{id:"text","source":"Your everyday."},{id:"text-1","source":"Elevated."}]},
    {id:"Home-span-text-link-2","label":"Discover accessories","fields":[{id:"text","source":"Discover accessories"}]}
  ]},
  {...{"page":"Home","path":"/","id":"Home-section-2","label":"section"}, elements: [
    {id:"Home-SectionHead","label":"A WORLD OF POSSIBILITIES","fields":[{id:"tag","source":"A WORLD OF POSSIBILITIES"},{id:"title","source":"A little something for every side of you."},{id:"link","source":"Explore all categories"}],"href":"/shop"}
  ]},
  {...{"page":"Home","path":"/","id":"Home-category-grid","label":"category grid"}, elements: [
    {id:"Home-img-4","label":"img","fields":[],"image":""}
  ]},
  {...{"page":"Home","path":"/","id":"Home-section-3","label":"section"}, elements: [
    {id:"Home-SectionHead-2","label":"WORTH A SECOND LOOK","fields":[{id:"tag","source":"WORTH A SECOND LOOK"},{id:"title","source":"Your next favorite is right here."},{id:"link","source":"Shop all finds"}],"href":"/shop"},
    {id:"Home-span-active","label":"Featured finds","fields":[{id:"text","source":"Featured finds"}]},
    {id:"Home-Link","label":"Just landed","fields":[{id:"text","source":"Just landed"}],"href":"/shop?sort=new"},
    {id:"Home-Link-2","label":"Little luxuries","fields":[{id:"text","source":"Little luxuries"}],"href":"/shop?sort=price-low"},
    {id:"Home-span-tab-note","label":"Good taste. Great discoveries.","fields":[{id:"text","source":"Good taste. Great discoveries."}]}
  ]},
  {...{"page":"Home","path":"/","id":"Home-product-grid","label":"product grid"}, elements: [

  ]},
  {page:"Home",path:"/",id:"Home-recently-viewed",label:"Recently viewed",elements:[
    {id:"Home-recently-viewed-title",label:"Recently viewed",fields:[{id:"text",source:"Recently viewed"}]},
    {id:"Home-recently-viewed-clear",label:"Clear history",fields:[{id:"text",source:"Clear history"}]}
  ]},
  {page:"Home",path:"/",id:"Home-best-sellers",label:"Best sellers",elements:[
    {id:"Home-best-sellers-title",label:"Best sellers",fields:[{id:"text",source:"Best sellers"}]}
  ]},
  {page:"Home",path:"/",id:"Home-most-viewed",label:"Most viewed",elements:[
    {id:"Home-most-viewed-title",label:"Most viewed",fields:[{id:"text",source:"Most viewed"}]}
  ]},
  {page:"Home",path:"/",id:"Home-favorites",label:"Your favorites",elements:[
    {id:"Home-favorites-title",label:"Your favorites",fields:[{id:"text",source:"Your favorites"}]},
    {id:"Home-favorites-link",label:"See all favorites",fields:[{id:"text",source:"See all favorites"}]}
  ]},
  {page:"Home",path:"/",id:"Home-category-products",label:"Homepage product categories",elements:[
    {id:"Home-category-products-link",label:"Shop all",fields:[{id:"text",source:"Shop all"}]}
  ]},
  {...{"page":"Home","path":"/","id":"Home-section-4","label":"section"}, elements: [
    {id:"Home-span-eyebrow-3","label":"REAL PEOPLE. REALLY GOOD THINGS.","fields":[{id:"text","source":"REAL PEOPLE. REALLY GOOD THINGS."}]},
    {id:"Home-h2-3","label":"Meet the stores","fields":[{id:"text","source":"Meet the stores"},{id:"text-1","source":"behind your favorites."}]},
    {id:"Home-p-2","label":"Small businesses with big ideas. Discover the makers,","fields":[{id:"text","source":"Small businesses with big ideas. Discover the makers,"},{id:"text-1","source":"curators, and independent minds behind the finds."}]},
    {id:"Home-Link-text-link","label":"Find your kind of store","fields":[{id:"text","source":"Find your kind of store"}],"href":"/stores"}
  ]},
  {page:"Vendors",path:"/stores",id:"Vendors-page",label:"Vendor directory",elements: [
    {id:"Vendors-h1",label:"Vendors",fields:[{id:"text",source:"Vendors"}]},
    {id:"Vendors-empty",label:"No stores are available yet",fields:[{id:"title",source:"No stores are available yet"}]},
    {id:"Home-img-5","label":"{0} collection","fields":[{id:"alt","source":"{0} collection"}],"image":""}
  ]},
  {...{"page":"Home","path":"/","id":"Home-section-5","label":"section"}, elements: [
    {id:"Home-img-6","label":"A calm, sunlit interior","fields":[{id:"alt","source":"A calm, sunlit interior"}],"image":"https://images.unsplash.com/photo-1618221195710-dd6b41faaea6?auto=format&fit=crop&w=1000&q=85"},
    {id:"Home-span-eyebrow-4","label":"THE FEEL-GOOD COLLECTION","fields":[{id:"text","source":"THE FEEL-GOOD COLLECTION"}]},
    {id:"Home-h2-4","label":"Little changes.","fields":[{id:"text","source":"Little changes."},{id:"text-1","source":"A whole new feeling."}]},
    {id:"Home-p-3","label":"Bring a fresh perspective to your everyday.","fields":[{id:"text","source":"Bring a fresh perspective to your everyday."},{id:"text-1","source":"Explore considered pieces for a life well lived."}]},
    {id:"Home-Link-btn-2","label":"Find your fresh start","fields":[{id:"text","source":"Find your fresh start"}],"href":"/shop?category=home"},
    {id:"Home-span-seasonal-stamp","label":"GOOD","fields":[{id:"text","source":"GOOD"},{id:"text-1","source":"THINGS"},{id:"text-2","source":"AHEAD ↗"}]}
  ]},
  {...{"page":"Home","path":"/","id":"Home-section-6","label":"section"}, elements: [
    {id:"Home-h3","label":"Shop with confidence","fields":[{id:"text","source":"Shop with confidence"}]},
    {id:"Home-p-4","label":"Clear seller details, transparent totals,","fields":[{id:"text","source":"Clear seller details, transparent totals,"},{id:"text-1","source":"and order updates in one place."}]},
    {id:"Home-h3-2","label":"A more thoughtful kind of shopping","fields":[{id:"text","source":"A more thoughtful kind of shopping"}]},
    {id:"Home-p-5","label":"Discover independent businesses","fields":[{id:"text","source":"Discover independent businesses"},{id:"text-1","source":"and the things they love to make."}]},
    {id:"Home-h3-3","label":"A little help, whenever you need it","fields":[{id:"text","source":"A little help, whenever you need it"}]},
    {id:"Home-p-6","label":"From first browse to your doorstep.","fields":[{id:"text","source":"From first browse to your doorstep."}]},
    {id:"Home-Link-3","label":"We’re here for you","fields":[{id:"text","source":"We’re here for you"}],"href":"/support"}
  ]},
  {...{"page":"Shared","path":"/shop","id":"ProductCard-article","label":"article"}, elements: [
    {id:"ProductCard-img","label":"img","fields":[],"image":""},
    {id:"ProductCard-span-product-badge","label":"Catalog preview","fields":[{id:"text","source":"Catalog preview"}]},
    {id:"ProductCard-span-product-badge-2","label":"Promoted","fields":[{id:"text","source":"Promoted"}]},
    {id:"ProductCard-span-product-badge-3","label":"A good find","fields":[{id:"text","source":"A good find"}]},
    {id:"ProductCard-span-product-badge-4","label":"Back soon","fields":[{id:"text","source":"Back soon"}]},
    {id:"ProductCard-checkout-unavailable","label":"Checkout unavailable","fields":[{id:"text","source":"Checkout unavailable"}]},
    {id:"ProductCard-add-cart","label":"Add to cart","fields":[{id:"text","source":"Add to cart"},{id:"aria-label","source":"Add {0} to cart"}]},
    {id:"ProductCard-buy-now","label":"Buy now","fields":[{id:"text","source":"Buy now"},{id:"aria-label","source":"Buy {0} now"}]},
    {id:"ProductCard-span-listing-card-type","label":"Service","fields":[{id:"text","source":"Service"}]},
    {id:"ProductCard-span-listing-card-type-2","label":"Digital download","fields":[{id:"text","source":"Digital download"}]},
    {id:"ProductCard-span-listing-card-type-3","label":"Rental","fields":[{id:"text","source":"Rental"}]}
  ]},
  {...{"page":"Shop","path":"/shop","id":"Shop-page","label":"page"}, elements: [
    {id:"Shop-span-eyebrow","label":"GOOD FINDS, ALL TOGETHER","fields":[{id:"text","source":"GOOD FINDS, ALL TOGETHER"}]},
    {id:"Shop-h1","label":"Results for “{0}”","fields":[{id:"text","source":"Results for “{0}”"}]},
    {id:"Shop-p-lead","label":"Thoughtful things, from stores with a story.","fields":[{id:"text","source":"Thoughtful things, from stores with a story."}]}
  ]},
  {...{"page":"Shop","path":"/shop","id":"Shop-breadcrumb","label":"breadcrumb"}, elements: [
    {id:"Shop-div-breadcrumb","label":"Discover","fields":[{id:"text","source":"Discover"}]},
    {id:"Shop-Link","label":"Home","fields":[{id:"text","source":"Home"}],"href":"/"}
  ]},
  {...{"page":"Shop","path":"/shop","id":"Shop-catalog-layout","label":"catalog layout"}, elements: [
    {id:"Shop-span","label":"{0} good finds","fields":[{id:"text","source":"{0} good finds"},{id:"text-1","source":"Finding your favorites…"}]},
    {id:"Shop-label-4","label":"Sort by","fields":[{id:"text","source":"Sort by"}]},
    {id:"Shop-option-8","label":"Featured","fields":[{id:"text","source":"Featured"}]},
    {id:"Shop-option-9","label":"Newest","fields":[{id:"text","source":"Newest"}]},
    {id:"Shop-option-10","label":"Price: low to high","fields":[{id:"text","source":"Price: low to high"}]},
    {id:"Shop-option-11","label":"Price: high to low","fields":[{id:"text","source":"Price: high to low"}]},
    {id:"Shop-Empty","label":"No finds just yet","fields":[{id:"title","source":"No finds just yet"}]},
    {id:"Shop-p","label":"Try a different search or clear a filter.","fields":[{id:"text","source":"Try a different search or clear a filter."}]},
    {id:"Shop-Link-btn","label":"Explore all products","fields":[{id:"text","source":"Explore all products"}],"href":"/shop"}
  ]},
  {...{"page":"Shop","path":"/shop","id":"Shop-aside","label":"aside"}, elements: [
    {id:"Shop-h3","label":"Make it your kind of find","fields":[{id:"text","source":"Make it your kind of find"}]},
    {id:"Shop-label","label":"Category","fields":[{id:"text","source":"Category"}]},
    {id:"Shop-option","label":"All categories","fields":[{id:"text","source":"All categories"}]},
    {id:"Shop-label-2","label":"Listing type","fields":[{id:"text","source":"Listing type"}]},
    {id:"Shop-option-2","label":"All listing types","fields":[{id:"text","source":"All listing types"}]},
    {id:"Shop-option-3","label":"Physical items","fields":[{id:"text","source":"Physical items"}]},
    {id:"Shop-option-4","label":"Services","fields":[{id:"text","source":"Services"}]},
    {id:"Shop-option-5","label":"Digital downloads","fields":[{id:"text","source":"Digital downloads"}]},
    {id:"Shop-option-6","label":"Rentals","fields":[{id:"text","source":"Rentals"}]},
    {id:"Shop-label-3","label":"Store","fields":[{id:"text","source":"Store"}]},
    {id:"Shop-option-7","label":"All stores","fields":[{id:"text","source":"All stores"}]},
    {id:"Shop-Field","label":"Min price","fields":[{id:"label","source":"Min price"}]},
    {id:"Shop-Field-2","label":"Max price","fields":[{id:"label","source":"Max price"}]},
    {id:"Shop-label-checkbox","label":"Available only","fields":[{id:"text","source":"Available only"}]},
    {id:"Shop-button-text-link","label":"Clear filters","fields":[{id:"text","source":"Clear filters"}]}
  ]},
  {...{"page":"Shop","path":"/shop","id":"Shop-product-grid","label":"product grid"}, elements: [

  ]},
  {...{"page":"Shop","path":"/shop","id":"Shop-page-2","label":"page"}, elements: [

  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-page","label":"page"}, elements: [

  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-page-2","label":"page"}, elements: [

  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-breadcrumb","label":"breadcrumb"}, elements: [
    {id:"Product-Link","label":"Home","fields":[{id:"text","source":"Home"}],"href":"/"}
  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-product-detail","label":"product detail"}, elements: [

  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-Listing-gallery","label":"Listing gallery"}, elements: [

  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-detail-copy","label":"detail copy"}, elements: [
    {id:"Product-p-muted","label":"Service","fields":[{id:"text","source":"Service"},{id:"text-1","source":"Rental"},{id:"text-2","source":"Digital download"}]},
    {id:"Product-p","label":"verified purchase reviews","fields":[{id:"text","source":"verified purchase reviews"}]},
    {id:"Product-span","label":"Choose your option","fields":[{id:"text","source":"Choose your option"}]},
    {id:"Product-option","label":"— unavailable","fields":[{id:"text","source":"— unavailable"}]},
    {id:"Product-p-available","label":"Catalog preview","fields":[{id:"text","source":"Catalog preview"},{id:"text-1","source":"Available after payment"},{id:"text-2","source":"{0} available to book"},{id:"text-3","source":"{0} in stock"},{id:"text-4","source":"Currently unavailable"}]},
    {id:"Product-Field","label":"Rental start (your local time)","fields":[{id:"label","source":"Rental start (your local time)"}]},
    {id:"Product-Field-2","label":"Duration ({0})","fields":[{id:"label","source":"Duration ({0})"}]},
    {id:"Product-p-small","label":"s allowed","fields":[{id:"text","source":"s allowed"}]},
    {id:"Product-p-2","label":"before discounts and taxes","fields":[{id:"text","source":"before discounts and taxes"}]},
    {id:"Product-p-muted-2","label":"This sample listing is available for browsing only.","fields":[{id:"text","source":"This sample listing is available for browsing only."}]},
    {id:"Product-button","label":"Decrease quantity","fields":[{id:"aria-label","source":"Decrease quantity"}]},
    {id:"Product-button-2","label":"Increase quantity","fields":[{id:"aria-label","source":"Increase quantity"}]},
    {id:"Product-button-btn","label":"Add to cart","fields":[{id:"text-1","source":"Add to cart"}]},
    {id:"Product-buy-now","label":"Buy now","fields":[{id:"text","source":"Buy now"}]},
    {id:"Product-button-icon-btn","label":"Save to wishlist","fields":[{id:"aria-label","source":"Save to wishlist"}]},
    {id:"Product-Link-text-link","label":"Get to know","fields":[{id:"text","source":"Get to know"}]}
  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-detail-perks","label":"detail perks"}, elements: [
    {id:"Product-p-3","label":"Download the file from your order after payment.","fields":[{id:"text","source":"Download the file from your order after payment."}]},
    {id:"Product-p-4","label":"The seller will contact you to arrange your service","fields":[{id:"text","source":"The seller will contact you to arrange your service"}]},
    {id:"Product-p-5","label":"The seller will arrange pickup and return with you.","fields":[{id:"text","source":"The seller will arrange pickup and return with you."}]},
    {id:"Product-p-6","label":"Processing:","fields":[{id:"text","source":"Processing:"},{id:"text-1","source":"1–3 business days"}]},
    {id:"Product-p-7","label":"Delivery costs and estimates shown at checkout.","fields":[{id:"text","source":"Delivery costs and estimates shown at checkout."}]},
    {id:"Product-p-8","label":"Returns within 30 days. Contact the seller before returning.","fields":[{id:"text","source":"Returns within 30 days. Contact the seller before returning."},{id:"text-1","source":"Contact the seller for refund terms."}]}
  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-section","label":"section"}, elements: [
    {id:"Product-h2","label":"From people who made it theirs.","fields":[{id:"text","source":"From people who made it theirs."}]},
    {id:"Product-span-2","label":"· Verified purchase","fields":[{id:"text","source":"· Verified purchase"}]},
    {id:"Product-p-muted-3","label":"No reviews yet. Verified buyers can leave a review from their order page.","fields":[{id:"text","source":"No reviews yet. Verified buyers can leave a review from their order page."}]}
  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-section-2","label":"section"}, elements: [
    {id:"Product-SectionHead","label":"KEEP EXPLORING","fields":[{id:"tag","source":"KEEP EXPLORING"},{id:"title","source":"A few more things you might love."},{id:"link","source":"Shop more"}],"href":"/shop"}
  ]},
  {...{"page":"Product details","path":"/product/","id":"Product-product-grid","label":"product grid"}, elements: [

  ]},
  {...{"page":"Storefront","path":"/store/","id":"StorePage-page","label":"page"}, elements: [

  ]},
  {...{"page":"Storefront","path":"/store/","id":"StorePage-page-2","label":"page"}, elements: [
    {id:"StorePage-SectionHead","label":"THE COLLECTION","fields":[{id:"tag","source":"THE COLLECTION"},{id:"title","source":"Good things from {0}."},{id:"link","source":"Explore all stores"}],"href":"/stores"},
    {id:"StorePage-p-powered","label":"Powered by","fields":[{id:"text","source":"Powered by"}]},
    {id:"StorePage-Link","label":"Lacuponera Digital ✦","fields":[{id:"text","source":"Lacuponera Digital ✦"}],"href":"/"}
  ]},
  {...{"page":"Storefront","path":"/store/","id":"StorePage-store-hero","label":"store hero"}, elements: [
    {id:"StorePage-img","label":"{0} store","fields":[{id:"alt","source":"{0} store"}],"image":""},
    {id:"StorePage-span-eyebrow","label":"AN INDEPENDENT LACUPONERA DIGITAL STORE","fields":[{id:"text","source":"AN INDEPENDENT LACUPONERA DIGITAL STORE"}]},
    {id:"StorePage-span","label":"Thoughtfully chosen. Made for you.","fields":[{id:"text","source":"Thoughtfully chosen. Made for you."}]}
  ]},
  {...{"page":"Storefront","path":"/store/","id":"StorePage-store-about","label":"store about"}, elements: [
    {id:"StorePage-h2","label":"A little about us.","fields":[{id:"text","source":"A little about us."}]},
    {id:"StorePage-h3","label":"Our promise","fields":[{id:"text","source":"Our promise"}]},
    {id:"StorePage-p","label":"Please contact the store for specific delivery and return terms.","fields":[{id:"text","source":"Please contact the store for specific delivery and return terms."}]}
  ]},
  {...{"page":"Storefront","path":"/store/","id":"StorePage-product-grid","label":"product grid"}, elements: [

  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-page","label":"page"}, elements: [
    {id:"Cart-Empty","label":"Your next good find is out there.","fields":[{id:"title","source":"Your next good find is out there."}]},
    {id:"Cart-p","label":"Your bag is empty. Let’s find something you’ll love.","fields":[{id:"text","source":"Your bag is empty. Let’s find something you’ll love."}]},
    {id:"Cart-Link-btn","label":"Explore the marketplace","fields":[{id:"text","source":"Explore the marketplace"}],"href":"/shop"}
  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-page-2","label":"page"}, elements: [

  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-breadcrumb","label":"breadcrumb"}, elements: [
    {id:"Cart-div-breadcrumb","label":"Your bag","fields":[{id:"text","source":"Your bag"}]},
    {id:"Cart-Link","label":"Keep discovering","fields":[{id:"text","source":"Keep discovering"}],"href":"/shop"}
  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-page-heading","label":"page heading"}, elements: [
    {id:"Cart-span-eyebrow","label":"A FEW GOOD CHOICES","fields":[{id:"text","source":"A FEW GOOD CHOICES"}]},
    {id:"Cart-h1","label":"Your shopping bag.","fields":[{id:"text","source":"Your shopping bag."}]},
    {id:"Cart-span","label":"items","fields":[{id:"text","source":"items"}]}
  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-checkout-layout","label":"checkout layout"}, elements: [
    {id:"Cart-Link-text-link-2","label":"A little more exploring","fields":[{id:"text","source":"A little more exploring"}],"href":"/shop"}
  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-section","label":"section"}, elements: [
    {id:"Cart-span-2","label":"Ships from this store","fields":[{id:"text","source":"Ships from this store"}]},
    {id:"Cart-img","label":"img","fields":[],"image":""},
    {id:"Cart-Link-text-link","label":"Change rental dates","fields":[{id:"text","source":"Change rental dates"}]},
    {id:"Cart-button-text-link","label":"Remove","fields":[{id:"text","source":"Remove"}]},
    {id:"Cart-button","label":"Decrease {0}","fields":[{id:"aria-label","source":"Decrease {0}"}]},
    {id:"Cart-button-2","label":"Increase {0}","fields":[{id:"aria-label","source":"Increase {0}"}]}
  ]},
  {...{"page":"Shopping bag","path":"/cart","id":"Cart-aside","label":"aside"}, elements: [
    {id:"Cart-h2","label":"The good things add up.","fields":[{id:"text","source":"The good things add up."}]},
    {id:"Cart-span-3","label":"Item subtotal ·","fields":[{id:"text","source":"Item subtotal ·"}]},
    {id:"Cart-p-muted","label":"Delivery, discounts, and any configured taxes are calculated at checkout.","fields":[{id:"text","source":"Delivery, discounts, and any configured taxes are calculated at checkout."}]},
    {id:"Cart-button-btn","label":"Continue to checkout","fields":[{id:"text","source":"Continue to checkout"}]},
    {id:"Cart-p-secure-note","label":"Guest checkout available","fields":[{id:"text","source":"Guest checkout available"}]},
    {id:"Cart-p-2","label":"Every good find supports an","fields":[{id:"text","source":"Every good find supports an"},{id:"text-1","source":"independent store."}]}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-page","label":"page"}, elements: [
    {id:"Checkout-Empty","label":"Your bag is empty","fields":[{id:"title","source":"Your bag is empty"}]},
    {id:"Checkout-Link-btn","label":"Find something good","fields":[{id:"text","source":"Find something good"}],"href":"/shop"}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-page-2","label":"page"}, elements: [
    {id:"Checkout-Link-text-link","label":"Back to your bag","fields":[{id:"text","source":"Back to your bag"}],"href":"/cart"}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-page-heading","label":"page heading"}, elements: [
    {id:"Checkout-h1","label":"A few details. Then it’s yours.","fields":[{id:"text","source":"A few details. Then it’s yours."}]},
    {id:"Checkout-span-secure-note","label":"Secure checkout","fields":[{id:"text","source":"Secure checkout"}]}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-checkout-layout","label":"checkout layout"}, elements: [
    {id:"Checkout-h2","label":"Where should we send your items?","fields":[{id:"text","source":"Where should we send your items?"},{id:"text-1","source":"Contact details"}]},
    {id:"Checkout-p-muted","label":"Checkout as a guest. No account needed.","fields":[{id:"text","source":"Checkout as a guest. No account needed."}]},
    {id:"Checkout-Field","label":"Email address","fields":[{id:"label","source":"Email address"}]},
    {id:"Checkout-Field-2","label":"Full name","fields":[{id:"label","source":"Full name"}]},
    {id:"Checkout-Field-3","label":"Street address","fields":[{id:"label","source":"Street address"}]},
    {id:"Checkout-Field-4","label":"Apartment, suite, etc. (optional)","fields":[{id:"label","source":"Apartment, suite, etc. (optional)"}]},
    {id:"Checkout-Field-5","label":"City","fields":[{id:"label","source":"City"}]},
    {id:"Checkout-Field-6","label":"State / region","fields":[{id:"label","source":"State / region"}]},
    {id:"Checkout-Field-7","label":"Postal code","fields":[{id:"label","source":"Postal code"}]},
    {id:"Checkout-span","label":"Country","fields":[{id:"text","source":"Country"}]},
    {id:"Checkout-label-checkbox","label":"Email me a reminder if I leave these finds behind.","fields":[{id:"text","source":"Email me a reminder if I leave these finds behind."}]},
    {id:"Checkout-button-btn","label":"Continue to delivery","fields":[{id:"text","source":"Continue to delivery"},{id:"text-1","source":"Review fulfillment"}]},
    {id:"Checkout-button-text-link","label":"Edit","fields":[{id:"text","source":"Edit"}]},
    {id:"Checkout-button-btn-2","label":"Continue to payment","fields":[{id:"text","source":"Continue to payment"}]}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-section","label":"section"}, elements: [
    {id:"Checkout-h3","label":"Delivery from {0}","fields":[{id:"text","source":"Delivery from {0}"}]},
    {id:"Checkout-p","label":"The seller will contact you to arrange your service.","fields":[{id:"text","source":"The seller will contact you to arrange your service."}]},
    {id:"Checkout-p-2","label":"The seller will arrange rental pickup and return after payment.","fields":[{id:"text","source":"The seller will arrange rental pickup and return after payment."}]},
    {id:"Checkout-p-3","label":"Download your files from the order after payment.","fields":[{id:"text","source":"Download your files from the order after payment."}]},
    {id:"Checkout-strong","label":"Free","fields":[{id:"text","source":"Free"}]}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-section-2","label":"section"}, elements: [
    {id:"Checkout-h2-2","label":"The final little step.","fields":[{id:"text","source":"The final little step."}]},
    {id:"Checkout-p-muted-2","label":"Choose how you’d like to pay. Your order total is shown before authorization.","fields":[{id:"text","source":"Choose how you’d like to pay. Your order total is shown before authorization."}]},
    {id:"Checkout-strong-2","label":"Local test payment","fields":[{id:"text","source":"Local test payment"},{id:"text-1","source":"Card & eligible wallets"}]},
    {id:"Checkout-p-4","label":"Simulate success, failure, or partial payment. No real money is charged.","fields":[{id:"text","source":"Simulate success, failure, or partial payment. No real money is charged."},{id:"text-1","source":"{0} · You’ll continue to secure provider-hosted checkout."}]},
    {id:"Checkout-p-5","label":"Each store may appear as a separate merchant charge.","fields":[{id:"text","source":"Each store may appear as a separate merchant charge."}]},
    {id:"Checkout-p-small","label":"By continuing, you accept the","fields":[{id:"text","source":"By continuing, you accept the"}]},
    {id:"Checkout-Link","label":"checkout and return terms","fields":[{id:"text","source":"checkout and return terms"}],"href":"/policies"},
    {id:"Checkout-button-btn-3","label":"Create test order","fields":[{id:"text","source":"Create test order"},{id:"text-1","source":"Continue to secure payment"}]}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Checkout-aside","label":"aside"}, elements: [
    {id:"Checkout-h2-3","label":"Your good finds.","fields":[{id:"text","source":"Your good finds."}]},
    {id:"Checkout-img","label":"img","fields":[],"image":""},
    {id:"Checkout-input","label":"Discount code","fields":[{id:"aria-label","source":"Discount code"},{id:"placeholder","source":"Discount code"}]},
    {id:"Checkout-button","label":"Apply","fields":[{id:"text","source":"Apply"}]},
    {id:"Checkout-p-test-note","label":"Local preview: tax configuration is not confirmed. Live checkout is gated until confi","fields":[{id:"text","source":"Local preview: tax configuration is not confirmed. Live checkout is gated until configured."}]},
    {id:"Checkout-p-secure-note","label":"Clear totals. No surprises.","fields":[{id:"text","source":"Clear totals. No surprises."}]}
  ]},
  {...{"page":"Checkout","path":"/checkout","id":"Summary-template","label":"Summary"}, elements: [
    {id:"Summary-span","label":"Items","fields":[{id:"text","source":"Items"}]},
    {id:"Summary-span-2","label":"Discount","fields":[{id:"text","source":"Discount"}]},
    {id:"Summary-span-3","label":"Delivery","fields":[{id:"text","source":"Delivery"}]},
    {id:"Summary-span-4","label":"Free","fields":[{id:"text","source":"Free"}]},
    {id:"Summary-span-5","label":"Tax","fields":[{id:"text","source":"Tax"}]},
    {id:"Summary-span-6","label":"Total","fields":[{id:"text","source":"Total"}]}
  ]},
  {...{"page":"Order details","path":"/order/","id":"Order-page","label":"page"}, elements: [

  ]},
  {...{"page":"Order details","path":"/order/","id":"Order-page-2","label":"page"}, elements: [
    {id:"Order-span-eyebrow","label":"LOCAL TEST ORDER","fields":[{id:"text","source":"LOCAL TEST ORDER"},{id:"text-1","source":"YOUR LACUPONERA DIGITAL ORDER"}]},
    {id:"Order-h1","label":"Your order needs attention.","fields":[{id:"text","source":"Your order needs attention."},{id:"text-1","source":"Your order is confirmed."},{id:"text-2","source":"Good things are on their way."},{id:"text-3","source":"Some stores are paid. Others are still pending."},{id:"text-4","source":"That payment didn’t go through."},{id:"text-5","source":"Your order is awaiting payment."}]},
    {id:"Order-p","label":"Thanks, {0}. Your stores will take it from here.","fields":[{id:"text","source":"Thanks, {0}. Your stores will take it from here."},{id:"text-1","source":"Your bag and address are saved. You can try checkout again."},{id:"text-2","source":"A redirect alone does not confirm payment. This page reflects verified payment status."}]},
    {id:"Order-span-order-reference","label":"Order","fields":[{id:"text","source":"Order"}]},
    {id:"Order-h3","label":"Test this checkout","fields":[{id:"text","source":"Test this checkout"}]},
    {id:"Order-p-2","label":"This is a local simulation. No payment provider is connected and no money will move.","fields":[{id:"text","source":"This is a local simulation. No payment provider is connected and no money will move."}]},
    {id:"Order-button-btn","label":"Pay remaining stores","fields":[{id:"text","source":"Pay remaining stores"},{id:"text-1","source":"Simulate successful payment"}]},
    {id:"Order-button-btn-2","label":"Simulate failure","fields":[{id:"text","source":"Simulate failure"}]},
    {id:"Order-button-btn-3","label":"Simulate partial payment","fields":[{id:"text","source":"Simulate partial payment"}]},
    {id:"Order-Link-btn","label":"Try checkout again","fields":[{id:"text","source":"Try checkout again"}],"href":"/checkout"},
    {id:"Order-button-btn-4","label":"Refresh payment status","fields":[{id:"text","source":"Refresh payment status"}]}
  ]},
  {...{"page":"Order details","path":"/order/","id":"Order-checkout-layout","label":"checkout layout"}, elements: [
    {id:"Order-button-btn-5","label":"Link to my verified account","fields":[{id:"text","source":"Link to my verified account"}]},
    {id:"Order-Link-text-link","label":"Need a hand with your order?","fields":[{id:"text","source":"Need a hand with your order?"}],"href":"/support"}
  ]},
  {...{"page":"Order details","path":"/order/","id":"Order-section","label":"section"}, elements: [
    {id:"Order-p-muted","label":"No shipping","fields":[{id:"text","source":"No shipping"},{id:"text-1","source":"Store pickup"},{id:"text-2","source":"Delivery"}]},
    {id:"Order-img","label":"img","fields":[],"image":""},
    {id:"Order-p-3","label":"· Qty","fields":[{id:"text","source":"· Qty"}]},
    {id:"Order-p-4","label":"This rental could not be confirmed. Contact the seller for next steps.","fields":[{id:"text","source":"This rental could not be confirmed. Contact the seller for next steps."}]},
    {id:"Order-p-5","label":"The seller will contact you about pickup and return.","fields":[{id:"text","source":"The seller will contact you about pickup and return."}]},
    {id:"Order-p-6","label":"Service completed","fields":[{id:"text","source":"Service completed"},{id:"text-1","source":"Service refunded"},{id:"text-2","source":"The seller will contact you to arrange the service."}]},
    {id:"Order-button-text-link","label":"Download","fields":[{id:"text","source":"Download"}]},
    {id:"Order-button-text-link-2","label":"Request return","fields":[{id:"text","source":"Request return"},{id:"text-1","source":"Request refund"}]},
    {id:"Order-button-text-link-3","label":"Leave a review","fields":[{id:"text","source":"Leave a review"}]}
  ]},
  {...{"page":"Order details","path":"/order/","id":"Order-section-2","label":"section"}, elements: [
    {id:"Order-h3-2","label":"Your return requests","fields":[{id:"text","source":"Your return requests"}]}
  ]},
  {...{"page":"Order details","path":"/order/","id":"Order-aside","label":"aside"}, elements: [
    {id:"Order-h3-3","label":"Order summary","fields":[{id:"text","source":"Order summary"}]},
    {id:"Order-h3-4","label":"Contact details","fields":[{id:"text","source":"Contact details"},{id:"text-1","source":"Delivery details"}]},
    {id:"Order-h3-5","label":"Make yourself at home.","fields":[{id:"text","source":"Make yourself at home."}]},
    {id:"Order-p-7","label":"Create an account to save your favorites. Keep this secure link to track this guest o","fields":[{id:"text","source":"Create an account to save your favorites. Keep this secure link to track this guest order."}]},
    {id:"Order-Link-btn-2","label":"Create an account","fields":[{id:"text","source":"Create an account"}],"href":"/account"}
  ]},
  {...{"page":"Account","path":"/account","id":"Account-page","label":"page"}, elements: [
    {id:"Account-span-eyebrow","label":"GOOD TO HAVE YOU HERE","fields":[{id:"text","source":"GOOD TO HAVE YOU HERE"}]},
    {id:"Account-h1","label":"Your kind of finds.","fields":[{id:"text","source":"Your kind of finds."},{id:"text-1","source":"Your kind of place."}]},
    {id:"Account-p","label":"Save the things you love, follow your orders,","fields":[{id:"text","source":"Save the things you love, follow your orders,"},{id:"text-1","source":"and discover your next favorite store."}]},
    {id:"Account-h2","label":"Make yourself at home.","fields":[{id:"text","source":"Make yourself at home."},{id:"text-1","source":"Welcome back."}]},
    {id:"Account-p-muted","label":"A few details, and you’re part of the community.","fields":[{id:"text","source":"A few details, and you’re part of the community."},{id:"text-1","source":"Sign in to your Lacuponera Digital account."}]},
    {id:"Account-Field","label":"Your name","fields":[{id:"label","source":"Your name"}]},
    {id:"Account-Field-2","label":"Email address","fields":[{id:"label","source":"Email address"}]},
    {id:"Account-Field-3","label":"Password","fields":[{id:"label","source":"Password"}]},
    {id:"Account-small-muted","label":"Use at least 12 characters.","fields":[{id:"text","source":"Use at least 12 characters."}]},
    {id:"Account-button-btn","label":"One moment…","fields":[{id:"text","source":"One moment…"},{id:"text-1","source":"Create account"},{id:"text-2","source":"Sign in"}]},
    {id:"Account-button-text-link","label":"Already have an account? Sign in","fields":[{id:"text","source":"Already have an account? Sign in"},{id:"text-1","source":"New here? Create an account"}]},
    {id:"Account-span-eyebrow-2","label":"LOCAL DEMO ACCESS","fields":[{id:"text","source":"LOCAL DEMO ACCESS"}]},
    {id:"Account-p-2","label":"Explore using a sample account.","fields":[{id:"text","source":"Explore using a sample account."}]}
  ]},
  {...{"page":"Account","path":"/account","id":"Account-page-2","label":"page"}, elements: [
    {id:"Account-div-notice","label":"Local email preview:","fields":[{id:"text","source":"Local email preview:"}]},
    {id:"Account-Link","label":"Verify your email address","fields":[{id:"text","source":"Verify your email address"}]},
    {id:"Account-div-notice-2","label":"Please verify your email using the link sent at registration.","fields":[{id:"text","source":"Please verify your email using the link sent at registration."}]},
    {id:"Account-Link-panel","label":"panel","fields":[],"href":"/wishlist"},
    {id:"Account-h3","label":"Your saved finds","fields":[{id:"text","source":"Your saved finds"}]},
    {id:"Account-p-3","label":"All the things you’ve had your eye on.","fields":[{id:"text","source":"All the things you’ve had your eye on."}]},
    {id:"Account-Link-panel-2","label":"panel","fields":[],"href":"/vendor"},
    {id:"Account-h3-2","label":"Your store workspace","fields":[{id:"text","source":"Your store workspace"}]},
    {id:"Account-p-4","label":"Products, orders, and the bigger picture.","fields":[{id:"text","source":"Products, orders, and the bigger picture."}]},
    {id:"Account-Link-panel-3","label":"panel","fields":[],"href":"/admin"},
    {id:"Account-h3-3","label":"Host workspace","fields":[{id:"text","source":"Host workspace"}]},
    {id:"Account-p-5","label":"Look after the Lacuponera Digital community.","fields":[{id:"text","source":"Look after the Lacuponera Digital community."}]},
    {id:"Account-h3-4","label":"loyalty points","fields":[{id:"text","source":"loyalty points"}]},
    {id:"Account-p-6","label":"Earned on paid product sales in the marketplace currency; adjusted for refunds.","fields":[{id:"text","source":"Earned on paid product sales in the marketplace currency; adjusted for refunds."}]},
    {id:"Account-button-text-link-3","label":"Redeem available points","fields":[{id:"text","source":"Redeem available points"}]},
    {id:"Account-button-text-link-4","label":"Create referral link","fields":[{id:"text","source":"Create referral link"}]},
    {id:"Account-p-small","label":"/?ref=","fields":[{id:"text","source":"/?ref="}]},
    {id:"Account-h2-2","label":"Your orders","fields":[{id:"text","source":"Your orders"}]},
    {id:"Account-strong","label":"Order","fields":[{id:"text","source":"Order"}]},
    {id:"Account-Empty","label":"Your first good find is waiting","fields":[{id:"title","source":"Your first good find is waiting"}]},
    {id:"Account-Link-btn","label":"Start exploring","fields":[{id:"text","source":"Start exploring"}],"href":"/shop"}
  ]},
  {...{"page":"Account","path":"/account","id":"Account-page-heading","label":"page heading"}, elements: [
    {id:"Account-span-eyebrow-3","label":"YOUR LITTLE CORNER OF LACUPONERA DIGITAL","fields":[{id:"text","source":"YOUR LITTLE CORNER OF LACUPONERA DIGITAL"}]},
    {id:"Account-h1-2","label":"Hello,","fields":[{id:"text","source":"Hello,"}]},
    {id:"Account-button-text-link-2","label":"Sign out","fields":[{id:"text","source":"Sign out"}]}
  ]},
  {...{"page":"Wishlist","path":"/wishlist","id":"Wishlist-page","label":"page"}, elements: [
    {id:"Wishlist-span-eyebrow","label":"KEEP THE GOOD ONES CLOSE","fields":[{id:"text","source":"KEEP THE GOOD ONES CLOSE"}]},
    {id:"Wishlist-h1","label":"Your saved finds.","fields":[{id:"text","source":"Your saved finds."}]},
    {id:"Wishlist-Empty","label":"A little space for your favorites","fields":[{id:"title","source":"A little space for your favorites"}]},
    {id:"Wishlist-p","label":"Tap the heart on anything you love. We’ll keep it here.","fields":[{id:"text","source":"Tap the heart on anything you love. We’ll keep it here."}]},
    {id:"Wishlist-Link-btn","label":"Find a favorite","fields":[{id:"text","source":"Find a favorite"}],"href":"/shop"}
  ]},
  {...{"page":"Wishlist","path":"/wishlist","id":"Wishlist-product-grid","label":"product grid"}, elements: [

  ]},
  {...{"page":"Sell","path":"/sell","id":"Sell-page","label":"page"}, elements: [
    {id:"Sell-h2","label":"Your story starts here.","fields":[{id:"text","source":"Your story starts here."}]},
    {id:"Sell-p-2","label":"Your application is in review. Visit your workspace to complete payment onboarding an","fields":[{id:"text","source":"Your application is in review. Visit your workspace to complete payment onboarding and draft your first products."}]},
    {id:"Sell-Link-btn","label":"Open your workspace","fields":[{id:"text","source":"Open your workspace"}],"href":"/vendor"},
    {id:"Sell-h2-2","label":"First, make yourself at home.","fields":[{id:"text","source":"First, make yourself at home."}]},
    {id:"Sell-p-3","label":"Create and verify your account to start your store application.","fields":[{id:"text","source":"Create and verify your account to start your store application."}]},
    {id:"Sell-Link-btn-2","label":"Create an account","fields":[{id:"text","source":"Create an account"}],"href":"/account"},
    {id:"Sell-h2-3","label":"Tell us about your store.","fields":[{id:"text","source":"Tell us about your store."}]},
    {id:"Sell-p-muted","label":"A real business starts with a few good details.","fields":[{id:"text","source":"A real business starts with a few good details."}]},
    {id:"Sell-Field","label":"Business / store name","fields":[{id:"label","source":"Business / store name"}]},
    {id:"Sell-Field-2","label":"Store URL slug","fields":[{id:"label","source":"Store URL slug"},{id:"placeholder","source":"your-store-name"}]},
    {id:"Sell-Field-3","label":"Business country (two-letter code)","fields":[{id:"label","source":"Business country (two-letter code)"},{id:"placeholder","source":"US"}]},
    {id:"Sell-span","label":"Primary category","fields":[{id:"text","source":"Primary category"}]},
    {id:"Sell-Field-4","label":"Business contact details","fields":[{id:"label","source":"Business contact details"}]},
    {id:"Sell-span-2","label":"Your story","fields":[{id:"text","source":"Your story"}]},
    {id:"Sell-textarea","label":"What makes your store yours?","fields":[{id:"placeholder","source":"What makes your store yours?"}]},
    {id:"Sell-label-checkbox","label":"I accept the","fields":[{id:"text","source":"I accept the"}]},
    {id:"Sell-Link","label":"commission, payout, and return policies (2026-01)","fields":[{id:"text","source":"commission, payout, and return policies (2026-01)"}],"href":"/policies"},
    {id:"Sell-p-test-note","label":"The illustrative commission is 10% of discounted product sales, excluding shipping an","fields":[{id:"text","source":"The illustrative commission is 10% of discounted product sales, excluding shipping and tax. Live terms require host confirmation. Seller verification is handled by the payment provider."}]},
    {id:"Sell-button-btn","label":"Submitting…","fields":[{id:"text","source":"Submitting…"},{id:"text-1","source":"Submit your application"},{id:"text-2","source":"Verify your email first"}]}
  ]},
  {...{"page":"Sell","path":"/sell","id":"Sell-sell-hero","label":"sell hero"}, elements: [
    {id:"Sell-span-eyebrow","label":"YOUR BIG IDEA BELONGS HERE","fields":[{id:"text","source":"YOUR BIG IDEA BELONGS HERE"}]},
    {id:"Sell-h1","label":"A little store.","fields":[{id:"text","source":"A little store."},{id:"text-1","source":"A world of possibility."}]},
    {id:"Sell-p","label":"Bring your products, your perspective, and your story.","fields":[{id:"text","source":"Bring your products, your perspective, and your story."},{id:"text-1","source":"We’ll bring them together with a community of curious shoppers."}]}
  ]},
  {...{"page":"Account links","path":"/verify","id":"TokenPage-page","label":"page"}, elements: [
    {id:"TokenPage-h1","label":"Verify your email.","fields":[{id:"text","source":"Verify your email."},{id:"text-1","source":"Manage your reminders."},{id:"text-2","source":"Bring your bag along."}]},
    {id:"TokenPage-p","label":"You’re all set.","fields":[{id:"text","source":"You’re all set."}]},
    {id:"TokenPage-Link-btn","label":"Continue","fields":[{id:"text","source":"Continue"}]},
    {id:"TokenPage-p-2","label":"Confirm this email address to finish setting up your account.","fields":[{id:"text","source":"Confirm this email address to finish setting up your account."},{id:"text-1","source":"Confirm to stop recovery reminders for this bag."},{id:"text-2","source":"Securely continue from your store to Lacuponera Digital checkout. This link can be used once."}]},
    {id:"TokenPage-button-btn","label":"Confirm & continue","fields":[{id:"text","source":"Confirm & continue"}]}
  ]},
  {...{"page":"Information pages","path":"/about","id":"InfoPage-page","label":"page"}, elements: [
    {id:"InfoPage-span-eyebrow","label":"A LITTLE CLARITY GOES A LONG WAY","fields":[{id:"text","source":"A LITTLE CLARITY GOES A LONG WAY"}]},
    {id:"InfoPage-h1","label":"Good finds. Great people.","fields":[{id:"text","source":"Good finds. Great people."},{id:"text-1","source":"We’re here to help."},{id:"text-2","source":"The details that matter."}]},
    {id:"InfoPage-h2","label":"Your order, all in one place.","fields":[{id:"text","source":"Your order, all in one place."}]},
    {id:"InfoPage-p","label":"Use the secure link saved at checkout, or sign in to view account orders. Each store’","fields":[{id:"text","source":"Use the secure link saved at checkout, or sign in to view account orders. Each store’s delivery progress is shown separately. Return requests can be opened directly from an eligible order item."}]},
    {id:"InfoPage-Link-btn","label":"Go to your account","fields":[{id:"text","source":"Go to your account"}],"href":"/account"},
    {id:"InfoPage-h2-2","label":"Sellers, make yourself at home.","fields":[{id:"text","source":"Sellers, make yourself at home."}]},
    {id:"InfoPage-p-2","label":"Your workspace includes product management, order fulfillment, return requests, state","fields":[{id:"text","source":"Your workspace includes product management, order fulfillment, return requests, statements, and your setup checklist."}]},
    {id:"InfoPage-Link-text-link","label":"Open seller workspace","fields":[{id:"text","source":"Open seller workspace"}],"href":"/vendor"},
    {id:"InfoPage-h2-3","label":"Shopping & returns","fields":[{id:"text","source":"Shopping & returns"}]},
    {id:"InfoPage-p-3","label":"Each store lists its own processing times and return terms. Delivery methods and pric","fields":[{id:"text","source":"Each store lists its own processing times and return terms. Delivery methods and prices are grouped by store at checkout. Request a return from your order page before sending anything back."}]},
    {id:"InfoPage-h2-4","label":"Seller policy · version 2026-01","fields":[{id:"text","source":"Seller policy · version 2026-01"}]},
    {id:"InfoPage-p-4","label":"The development default commission is 10% of product subtotal after discounts, exclud","fields":[{id:"text","source":"The development default commission is 10% of product subtotal after discounts, excluding tax and shipping. Provider processing fees, transfers, and bank payouts are separate. This illustrative policy must be confirmed before live selling."}]},
    {id:"InfoPage-h2-5","label":"Privacy","fields":[{id:"text","source":"Privacy"}]},
    {id:"InfoPage-p-5","label":"Lacuponera Digital uses host-only session cookies for account and cart access. Paymen","fields":[{id:"text","source":"Lacuponera Digital uses host-only session cookies for account and cart access. Payment details are collected on the configured payment provider’s hosted checkout. Guest order links are scoped and expire after 30 days. Do not share them."}]},
    {id:"InfoPage-h2-6","label":"Local development edition","fields":[{id:"text","source":"Local development edition"}]},
    {id:"InfoPage-p-6","label":"Sample catalog items and test transactions are not real offers or payments. Operating","fields":[{id:"text","source":"Sample catalog items and test transactions are not real offers or payments. Operating countries, seller eligibility, tax policy, payout terms, SMTP delivery, and production domain provisioning must be confirmed before launch."}]}
  ]}
];
