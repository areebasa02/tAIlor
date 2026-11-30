"""
Regenerate all unrepresentative or flawed wardrobe PNGs in public/wardrobe/
using locally cached RealVisXL_V5.0_Lightning + BiRefNet_lite.

Outputs:
- Photorealistic isolated studio e-commerce product shot matching exact silhouette,
  color, material, and dress level from src/data/personaData.ts
- 100% transparent RGBA background, decontaminated edges, tightly cropped (~24px margin, max side <= 720px)
"""

from __future__ import annotations

import gc
import time
from pathlib import Path
from typing import Dict, Tuple

import numpy as np
import torch
import torch.nn.functional as F
from PIL import Image, ImageFilter
from torchvision import transforms

ROOT = Path(__file__).resolve().parent.parent
WARDROBE_DIR = ROOT / "public" / "wardrobe"

# Map filename -> (category_kind, specific studio item description, optional extra negative terms)
# category_kind in {"shoe", "garment", "accessory", "jewelry"}
ITEMS_TO_REGENERATE: Dict[str, Tuple[str, str, str]] = {
    # --- SHOES (36 items) ---
    "black-pointed-toe-ankle-boots.png": (
        "shoe",
        "sleek closed pointed-toe jet-black smooth leather ankle boots, ankle-high shaft, side zipper, low sculpted block heel, fully enclosed leather boot upper",
        "open toe, strappy sandal, stiletto sandal, peep toe, bare skin, straps",
    ),
    "espresso-leather-chelsea-boots.png": (
        "shoe",
        "classic ankle-high dark espresso brown full-grain leather Chelsea boots with dark elastic side gusset panels and ankle pull tab, rounded almond toe, stacked leather sole",
        "low loafer, slip-on shoe, laces, sneaker, sandal, open ankle",
    ),
    "black-bit-buckle-dress-loafers.png": (
        "shoe",
        "polished onyx black calfskin leather Italian horsebit dress loafers featuring a gleaming silver metal horsebit bar buckle across the vamp, low dress heel",
        "laces, plain vamp, athletic sneaker, sandal",
    ),
    "black-canvas-platform-slip-ons.png": (
        "shoe",
        "solid matte onyx black washed cotton canvas platform slip-on skate sneakers with elastic side gores and thick flat white vulcanized platform sole",
        "plaid, checkerboard, laces, high heel, sandal",
    ),
    "black-cushioned-ballet-loafers.png": (
        "shoe",
        "closed-toe jet-black soft nappa leather cushioned ballet flat loafers, sleek rounded almond toe, padded footbed, low flat sole",
        "strappy sandal, studs, open toe, high heel, wedge",
    ),
    "black-leather-dress-oxfords.png": (
        "shoe",
        "classic polished black full-grain calfskin cap-toe lace-up dress Oxford shoes with closed five-eyelet lacing and sleek stitched leather sole",
        "slip-on loafer, laceless, sneaker, boot",
    ),
    "black-lug-sole-mary-janes.png": (
        "shoe",
        "chunky matte black leather closed-toe lug-sole Mary Jane shoes with single buckled strap across the instep and thick treaded platform lug sole",
        "open toe, sandal, beige, stiletto, laces",
    ),
    "black-slip-on-leather-loafers.png": (
        "shoe",
        "minimalist matte black full-grain soft leather penny slip-on loafers with clean moc-stitched apron toe and low rubber dress sole",
        "laces, athletic sneaker, sandal, boot",
    ),
    "black-suede-platform-sneakers.png": (
        "shoe",
        "all-black velvety calfskin suede low-top platform fashion sneakers with thick elevated cushioned cup sole, tonal black laces, no red trim",
        "red, canvas converse, high top, athletic running shoe",
    ),
    "blush-suede-ballet-flats.png": (
        "shoe",
        "soft dusty blush pastel pink velvety suede closed-toe ballet flats with delicate rounded toe and flat cushioned sole",
        "sport sandal, straps, hot pink, open toe, flip flop, sneaker",
    ),
    "burgundy-velvet-smoking-loafers.png": (
        "shoe",
        "luxurious deep plum burgundy plush velvet formal smoking slippers dress loafers with grosgrain piping trim and low black dress heel",
        "sandal, flip flop, open toe, laces, sneaker",
    ),
    "champagne-gold-cushioned-dress-flats.png": (
        "shoe",
        "luminous champagne gold soft metallic nappa leather closed-toe cushioned dress ballet flats with subtle elastic Mary-Jane comfort strap and flat sole",
        "high heel, wedge, open toe strappy sandal, stiletto",
    ),
    "charcoal-cushioned-block-heel-loafers.png": (
        "shoe",
        "charcoal slate matte leather closed-toe tailored penny loafers with padded collar and stable medium 1.5-inch block heel",
        "open toe, stiletto, bow pump, sneaker, sandal",
    ),
    "charcoal-knit-slip-on-runners.png": (
        "shoe",
        "sleek slate-charcoal breathable mesh knit laceless slip-on sock runner sneakers with sculpted white cushioned EVA sole, monochrome charcoal and white",
        "pink, neon, shoelaces, leather boot",
    ),
    "chunky-platform-sneakers.png": (
        "shoe",
        "clean cloud-white canvas and leather chunky platform low-top sneakers with thick sculpted white EVA platform sole and tonal white laces",
        "split toe, tabi, velcro strap, sandal, neon",
    ),
    "cognac-plain-toe-leather-derbies.png": (
        "shoe",
        "warm cognac tan smooth full-grain leather plain-toe lace-up derby dress shoes with open lacing, smooth unperforated vamp, and cushioned crepe-leather sole",
        "wingtip brogue perforations, slip-on, boot, sneaker",
    ),
    "cream-and-gold-retro-court-sneakers.png": (
        "shoe",
        "warm cream pebbled leather low-top retro tennis court sneakers accented with a metallic 18k gold heel tab and subtle gold side detail, cream rubber cup sole",
        "green stripes, black stripes, running mesh, high top",
    ),
    "cream-block-heel-slip-on-pumps.png": (
        "shoe",
        "bright warm cream smooth leather closed-toe almond-toe court slip-on pumps with wide stable 2-inch block heel",
        "open toe, sandal, flip flop, stiletto, straps",
    ),
    "cream-horsebit-tailored-loafers.png": (
        "shoe",
        "ivory cream smooth Italian calfskin tailored loafers featuring polished 18k gold horsebit hardware across the vamp and low stacked leather heel",
        "flip flop, thong sandal, open toe, sneaker, laces",
    ),
    "cream-lug-sole-penny-loafers.png": (
        "shoe",
        "warm ivory cream supple leather chunky lug-sole penny loafers with classic slotted penny keeper strap and thick cream treaded lug sole",
        "blue stripes, canvas sneaker, sandal, open toe",
    ),
    "deep-burgundy-patent-mary-jane-flats.png": (
        "shoe",
        "rich berry burgundy high-gloss patent leather closed-toe Mary Jane flat shoes with thin instep strap and small gold buckle",
        "flip flop, thong sandal, open toe, sneaker, high stiletto",
    ),
    "espresso-crocodile-embossed-block-heels.png": (
        "shoe",
        "dark espresso brown glossy crocodile-embossed calfskin leather closed square-almond-toe pumps with architectural block heel",
        "peep toe, open toe, slingback sandal, flat",
    ),
    "espresso-matte-leather-derbies.png": (
        "shoe",
        "dark walnut espresso tumbled matte full-grain leather lace-up derby dress shoes with four eyelets and dark welt sole",
        "light tan, glossy patent, slip-on loafer, sneaker",
    ),
    "ivory-woven-leather-mules.png": (
        "shoe",
        "warm ivory artisanal woven intrecciato nappa leather backless flat slip-on mules with closed almond woven leather front vamp and open heel",
        "thong toe loop, flip flop, ankle strap, sneaker, boot",
    ),
    "jet-black-slip-on-cushioned-sneakers.png": (
        "shoe",
        "jet-black hands-free step-in stretch knit and smooth leather laceless slip-on cushioned sneakers with crisp white contrast cushioned sole",
        "yellow, neon, shoelaces, Puma stripe",
    ),
    "metallic-gold-strappy-kitten-heels.png": (
        "shoe",
        "glamorous mirrored metallic 18k gold kidskin leather strappy evening heels with delicate ankle strap and low 1.5-inch kitten heel, gold insole",
        "black wedge, rubber flip flop, thong sandal, chunky boot",
    ),
    "navy-suede-cushioned-slip-on-loafers.png": (
        "shoe",
        "rich cobalt-navy brushed suede cushioned slip-on penny loafers with moccasin stitched toe and comfortable dark rubber sole",
        "athletic sneaker, grey mesh, straps, laces",
    ),
    "navy-suede-low-top-sneakers.png": (
        "shoe",
        "minimalist midnight-navy Italian calfskin suede low-top court sneakers with tonal navy laces and classic warm honey-brown rubber gum sole",
        "giant brand text, red logo, high top, running shoe",
    ),
    "oatmeal-suede-slip-on-mules.png": (
        "shoe",
        "warm oatmeal beige brushed suede backless slip-on clog mules with contoured natural cork footbed and adjustable matte buckle strap, closed round suede front",
        "high top basketball sneaker, laces, Nike swoosh, stiletto",
    ),
    "onyx-patent-low-block-heel-loafers.png": (
        "shoe",
        "glossy onyx black patent leather closed-toe tailored loafers with low 1-inch wide block heel and sleek penny keeper strap",
        "thong sandal, open toe, wedge flip flop, sneaker",
    ),
    "oxblood-double-monk-dress-shoes.png": (
        "shoe",
        "hand-burnished deep oxblood burgundy full-grain leather double-monk-strap formal dress shoes featuring twin leather straps and two silver metal buckles across the instep",
        "plain slip-on loafer, shoelaces, sneaker, sandal",
    ),
    "pearl-silver-ankle-strap-flats.png": (
        "shoe",
        "elegant formal moonlit pearl-silver luminous satin closed pointed-toe d'Orsay dress flats with a delicate silver ankle strap and small buckle",
        "flip flop, beach slide, purple strap, open toe sandal, sneaker",
    ),
    "stark-ivory-cushioned-driving-loafers.png": (
        "shoe",
        "stark ivory white pebbled soft leather cushioned moccasin driving loafers with stitched apron toe and flexible rubber pebble driving sole",
        "flip flop, thong sandal, open toe, high heel, laces",
    ),
    "stone-suede-penny-loafers.png": (
        "shoe",
        "light warm stone-beige unlined soft Italian suede classic penny loafers with clean slotted penny strap across vamp and leather sole",
        "fringe, tassels, beads, laces, boot, sandal",
    ),
    "tan-leather-loafers.png": (
        "shoe",
        "warm cognac-tan smooth cushioned calfskin leather classic slip-on penny loafers with moccasin toe stitching",
        "shoelaces, dark brown oxford, sneaker, boot",
    ),
    "warm-tan-burnished-dress-loafers.png": (
        "shoe",
        "burnished saddle-tan Italian calfskin leather tailored slip-on dress loafers with sleek almond toe and stacked leather heel",
        "curled elf toe, laces, sneaker, sandal",
    ),
    "white-leather-sneakers.png": (
        "shoe",
        "crisp pure white full-grain smooth leather minimalist low-top court sneakers with clean white laces and flat white cup sole, no logos",
        "blue trim, text, crest logo, running mesh",
    ),

    # --- GARMENTS: TOPS, BOTTOMS, OUTERWEAR, FULL BODY (52 items) ---
    "black-and-ivory-contrast-trim-cardigan-top.png": (
        "garment",
        "chic Parisian onyx black fine-knit long-sleeve button-front cardigan sweater top edged with stark ivory white contrast trim along the crew neckline, front placket, cuffs, and two small chest pockets",
        "sports bra, sleeveless crop top, athletic swoosh",
    ),
    "black-and-white-wrap-midi-dress.png": (
        "garment",
        "sophisticated high-contrast onyx black and crisp white colorblock long-sleeve surplice V-neck wrap midi dress with waist tie belt in fluid modal jersey",
        "terrycloth bathrobe, spa robe, wooden hanger",
    ),
    "black-oversized-knit-duster-cardigan.png": (
        "garment",
        "cozy midnight-black cloud-soft chenille chunky rib-knit longline open-front oversized duster cardigan coat reaching knee length with patch pockets",
        "pullover V-neck sweater, closed front, Nike logo",
    ),
    "blue-jeans.png": (
        "garment",
        "classic medium-blue wash straight-leg five-pocket cotton denim jeans laid flat front view",
        "grey shadow rectangle, ripped holes, shorts",
    ),
    "burgundy-merino-quarter-zip-pullover.png": (
        "garment",
        "deep merlot burgundy extra-fine Italian merino wool long-sleeve quarter-zip mock-neck pullover sweater with silver half-zipper pull at collar",
        "crewneck without zipper, hoodie, graphic print",
    ),
    "burgundy-soft-scoop-tee.png": (
        "garment",
        "solid deep burgundy smooth modal-cotton short-sleeve scoop-neck t-shirt, plain clean fabric with zero text or graphics",
        "printed letters, JUST DO IT, logo, crew neck",
    ),
    "camel-unstructured-hopsack-blazer.png": (
        "garment",
        "tailored warm camel tan breathable wool hopsack unstructured single-breasted two-button blazer jacket with notch lapels and patch pockets",
        "cartoon vector, puffer jacket, double breasted trench",
    ),
    "camel-wide-trousers.png": (
        "garment",
        "warm camel tan tailored high-waisted wide-leg soft twill dress trousers, clean front drape",
        "grey shadow rectangle, skinny jeans, cargo pockets",
    ),
    "canary-yellow-high-visibility-rain-parka.png": (
        "garment",
        "bright canary yellow waterproof coated cotton hooded rain parka jacket with snap-button storm flap, drawstring hood, and flap pockets",
        "dress shirt, short sleeves, cartoon illustration",
    ),
    "charcoal-celestial-graphic-crewneck.png": (
        "garment",
        "washed dark charcoal brushed cotton fleece long-sleeve crewneck pullover sweatshirt featuring an artistic minimalist silver-cream crescent moon and stars celestial line-art print centered on the chest",
        "hoodie, zipper, Nike swoosh, plain blank shirt",
    ),
    "charcoal-herringbone-tailored-topcoat.png": (
        "garment",
        "executive dark charcoal grey herringbone wool-cashmere tailored single-breasted three-button knee-length overcoat topcoat with sharp notch lapels",
        "quilted puffer jacket, nylon down coat, hood",
    ),
    "charcoal-wool-dress-trousers.png": (
        "garment",
        "deep charcoal grey worsted wool tailored flat-front menswear dress trousers with crisp center crease",
        "grey shadow rectangle, sweatpants, jeans",
    ),
    "cobalt-blue-rib-knit-midi-dress.png": (
        "garment",
        "vivid cobalt royal blue vertical rib-knit fitted V-neck midi dress with three-quarter sleeves and waist tie belt",
        "flat cartoon vector, ballgown, mini skirt",
    ),
    "cream-linen-blouse.png": (
        "garment",
        "warm natural cream 100% linen relaxed V-neck collared long-sleeve button-front blouse",
        "cool grey, rectangular drop shadow, t-shirt",
    ),
    "cream-linen-button-down.png": (
        "garment",
        "solid warm cream breathable linen-cotton long-sleeve tailored button-down collar shirt, plain solid cream woven linen texture",
        "pink stripes, plaid, short sleeves",
    ),
    "crimson-tactile-boucle-knit-top.png": (
        "garment",
        "vivid crimson red textured cotton bouclé short-sleeve crew-neck knit sweater top, rich nubby bouclé yarn texture, solid crimson red",
        "graphic t-shirt, text, Nike, Air Max",
    ),
    "crisp-white-cotton-tee.png": (
        "garment",
        "pure crisp solid white 100% combed cotton classic crew-neck short-sleeve t-shirt, completely plain blank white cotton",
        "graphic print, sports logo, text, v-neck",
    ),
    "crisp-white-oxford-shirt.png": (
        "garment",
        "full unfolded crisp pure white Egyptian cotton long-sleeve button-down Oxford dress shirt shown completely open with full sleeves and hem visible",
        "folded in package, square folded shirt, tie",
    ),
    "cropped-black-tweed-jacket-with-gold-buttons.png": (
        "garment",
        "chic Parisian cropped onyx-black textured French bouclé tweed collarless jacket adorned with sculpted gleaming gold crest buttons down the front and four front pockets",
        "soccer track jacket, zipper, athletic logo, hood",
    ),
    "dark-indigo-pull-on-denim.png": (
        "garment",
        "deep dark indigo stretch knit pull-on straight-leg denim jeans with smooth flat elastic waistband and clean dark wash",
        "grey shadow rectangle, ripped distressed denim",
    ),
    "detected-cotton-tee.png": (
        "garment",
        "clean heather steel-blue combed cotton short-sleeve crew-neck t-shirt, solid color",
        "striped polo, collar buttons, brand logo",
    ),
    "dusty-rose-tiered-tulle-midi-dress.png": (
        "garment",
        "romantic dusty pastel rose layered tiered soft tulle mesh A-line midi dress with sheer flutter sleeves and lined bodice",
        "flat cartoon drawing, neon pink, satin slip",
    ),
    "earth-tone-quilted-jacket.png": (
        "garment",
        "warm chestnut brown diamond-quilted lightweight nylon utility jacket with corduroy collar and snap-button front",
        "cyan blue, two-tone neon colorblock, heavy down puffer",
    ),
    "emerald-satin-wrap-top.png": (
        "garment",
        "deep rich emerald-teal luminous silk-satin long-sleeve crossover V-neck wrap blouse top with side waist tie",
        "mint t-shirt, short sleeve graphic tee, matte cotton",
    ),
    "forest-olive-cotton-chore-blazer.png": (
        "garment",
        "forest olive green washed organic cotton twill unstructured three-button workwear chore blazer jacket with three square patch pockets and notch collar",
        "blue puffer jacket, quilted nylon, zipper",
    ),
    "heather-grey-snoopy-varsity-sweatshirt.png": (
        "garment",
        "light vintage heather-grey fleece crewneck pullover varsity sweatshirt featuring a classic retro Snoopy beagle collegiate graphic screenprinted on the center chest, ribbed collar cuffs and hem",
        "dark striped zip hoodie, hood, zipper, Nike swoosh",
    ),
    "heather-grey-zip-hoodie.png": (
        "garment",
        "classic medium heather-grey French terry cotton full-zip hoodie sweatshirt with drawstring hood, metal front zipper, and split kangaroo pocket",
        "neon yellow collar, quarter-zip without hood, pullover",
    ),
    "high-contrast-black-trench-coat.png": (
        "garment",
        "sharp midnight-black smooth cotton gabardine double-breasted belted classic trench coat with storm flaps, lapels, and waist buckle belt",
        "red puffer jacket, quilted nylon, hood",
    ),
    "ivory-relaxed-linen-pants.png": (
        "garment",
        "solid bright warm ivory soft-washed flax linen relaxed wide-leg trousers, uniform solid ivory color from waistband to hem",
        "two-tone dip dye, brown cuffs, shorts",
    ),
    "lavender-cable-knit-sweater.png": (
        "garment",
        "soft pastel lavender brushed cotton cozy braided cable-knit crew-neck long-sleeve pullover sweater with pronounced raised cable-knit pattern",
        "cardigan buttons, hoodie, dark purple",
    ),
    "lilac-crushed-velvet-camisole-tee.png": (
        "garment",
        "pastel lilac plush luminous crushed stretch-velvet short cap-sleeve scoop-neck baby tee camisole top, rich shimmering velvet texture, solid lilac",
        "printed text, JUST DO IT, matte jersey graphic tee",
    ),
    "moss-green-linen-camp-collar-shirt.png": (
        "garment",
        "deep moss olive-green 100% washed Belgian linen relaxed short-sleeve open Cuban camp-collar button-up shirt",
        "flat cartoon vector, long sleeves, polo",
    ),
    "navy-crew-tee.png": (
        "garment",
        "deep navy blue combed cotton classic short-sleeve crew-neck t-shirt, clean solid navy",
        "long sleeves, sweater, graphic print",
    ),
    "navy-micro-check-dress-shirt.png": (
        "garment",
        "tailored navy blue subtle micro-check cotton poplin long-sleeve spread-collar button-up dress shirt",
        "flat cartoon vector, flannel plaid, short sleeves",
    ),
    "navy-pima-crew-tee.png": (
        "garment",
        "deep navy smooth luxury Pima cotton short-sleeve crew-neck t-shirt, solid navy blue",
        "long sleeves, polo collar, stripes, graphic",
    ),
    "navy-relaxed-crew-tee.png": (
        "garment",
        "relaxed-fit deep navy soft cotton short-sleeve crew-neck t-shirt, plain solid navy with zero graphics",
        "red skull print, graphic tee, black shirt",
    ),
    "navy-structured-knit-blazer.png": (
        "garment",
        "executive deep navy structured piqué-knit tailored single-breasted two-button blazer jacket with clean notch lapels and welt pockets",
        "hooded puffer coat, quilted soccer jacket, zipper",
    ),
    "pleated-champagne-satin-midi-skirt.png": (
        "garment",
        "lustrous warm champagne-gold sunray accordion-pleated flowing satin high-waisted A-line midi skirt",
        "flat vector drawing, mini skirt, pants",
    ),
    "pleated-charcoal-midi-skirt.png": (
        "garment",
        "elegant formal charcoal-grey fine accordion-pleated chiffon A-line midi skirt with smooth waistband",
        "attached leggings, athletic tennis skort, shorts",
    ),
    "plum-satin-pull-on-midi-skirt.png": (
        "garment",
        "deep rich plum-purple fluid silk-touch bias-cut satin pull-on slip midi skirt with covered elastic waist and soft drape",
        "flat vector drawing, stiff pleats, mini skirt",
    ),
    "ruby-magenta-belted-tailored-jumpsuit.png": (
        "garment",
        "bold ruby-magenta tailored structured crepe wide-leg long-sleeve collared jumpsuit with matching fabric waist belt and brushed gold square buckle",
        "flat cartoon vector, short romper, dress",
    ),
    "sage-green-waffle-henley.png": (
        "garment",
        "earthy muted sage-green thermal waffle-knit cotton long-sleeve three-button Henley shirt",
        "grey shadow rectangle, hoodie, collar",
    ),
    "sandstone-drawstring-linen-trousers.png": (
        "garment",
        "warm sandstone beige relaxed-fit washed flax linen straight-leg trousers with tied linen waist drawstring",
        "flat cartoon vector, shorts, cargo pants",
    ),
    "slate-bomber-jacket.png": (
        "garment",
        "sleek matte slate-grey technical twill zip-front MA-1 bomber jacket with ribbed knit baseball collar, ribbed cuffs, and ribbed hem",
        "quilted puffer coat, hood, parka",
    ),
    "snoopy-embroidered-collegiate-cardigan.png": (
        "garment",
        "preppy deep-navy combed cotton V-neck button-front collegiate knit cardigan sweater with cream varsity sleeve stripes and a neat small chenille-embroidered white Snoopy beagle patch on the left chest",
        "hooded puffer jacket, nylon windbreaker, zipper",
    ),
    "snoopy-graphic-studio-tee.png": (
        "garment",
        "vintage warm cream ring-spun cotton short-sleeve crew-neck t-shirt featuring a charming black-and-white classic Snoopy beagle illustration screenprinted in the center of the chest",
        "JUST DO IT, Nike text, plain blank tee, hoodie",
    ),
    "stark-white-tailored-pull-on-palazzo-pants.png": (
        "garment",
        "stark crisp white heavy crepe high-waisted wide-leg tailored pull-on palazzo trousers with smooth flat front waistband and flowing wide legs",
        "flat cartoon vector, skinny jeans, shorts",
    ),
    "stone-pleated-linen-blend-trousers.png": (
        "garment",
        "light warm stone-beige tailored front-pleated breathable linen-wool dress trousers with crisp drape",
        "flat cartoon vector, vertical bold stripes, shorts",
    ),
    "tailored-cream-blazer.png": (
        "garment",
        "sharp warm cream tailored cotton-linen single-breasted two-button blazer jacket with notch lapels and flap pockets",
        "blue soccer track jacket, zipper, stripes, hood",
    ),
    "teal-gabardine-trench.png": (
        "garment",
        "structured deep ocean-teal water-resistant cotton gabardine double-breasted belted midi trench coat with lapels and storm flap",
        "red and blue windbreaker, athletic hoodie, puffer",
    ),
    "terracotta-garment-dyed-pocket-tee.png": (
        "garment",
        "earthy muted terracotta rust-clay garment-dyed organic slub cotton short-sleeve crew-neck t-shirt with a stitched patch pocket on the left chest, zero logos",
        "neon coral athletic jersey, Nike swoosh, V-neck",
    ),

    # --- ACCESSORIES & BAGS (10 items) ---
    "black-velvet-mini-backpack.png": (
        "accessory",
        "chic quilted plush matte black velvet mini fashion backpack with gleaming silver zipper hardware and top loop handle",
        "large nylon school backpack, sporty brand patch",
    ),
    "cognac-leather-laptop-briefcase.png": (
        "accessory",
        "executive burnished cognac brown full-grain vegetable-tanned leather slim structured laptop briefcase bag with twin leather top handles and brass zip",
        "black canvas messenger bag, backpack",
    ),
    "high-contrast-black-and-gold-structured-handbag.png": (
        "accessory",
        "luxury structured onyx-black crossgrain saffiano leather top-handle handbag featuring a gleaming 18k gold magnetic clasp lock and gold handle rings",
        "checkerboard pattern, white print, slouchy canvas",
    ),
    "olive-waxed-canvas-weekender-backpack.png": (
        "accessory",
        "heritage sage-olive weatherproof waxed-canvas weekender rucksack backpack with dark brown leather buckle straps and brass hardware, zero text logos",
        "nylon schoolbag, white printed text, neon",
    ),
    "ribbed-charcoal-knit-beanie.png": (
        "accessory",
        "cozy cuffed vertical-ribbed dark charcoal grey cotton-cashmere knit winter beanie hat, folded rib cuff, no brim",
        "baseball cap, visor brim, Puma cat logo",
    ),
    "silk-navy-pocket-square.png": (
        "accessory",
        "neatly folded executive deep-navy 100% twill silk suit pocket square handkerchief with crisp hand-rolled piped edge, flat square fold",
        "long necktie, bow tie, scarf",
    ),
    "silver-chronograph-watch.png": (
        "accessory",
        "sleek brushed silver stainless-steel chronograph wristwatch with silver-white three-subdial face and woven stainless-steel Milanese mesh bracelet strap",
        "leather strap, gold watch, rubber band",
    ),
    "snoopy-illustrated-canvas-book-tote.png": (
        "accessory",
        "structured heavyweight natural cream cotton canvas book tote bag with deep crimson canvas shoulder straps and a charming classic black-and-white Snoopy beagle reading a book illustration printed cleanly on the front",
        "all-over chaotic graffiti pattern, pasted red box border, backpack",
    ),
    "soft-cashmere-wrap-scarf.png": (
        "accessory",
        "luxurious deep emerald-teal 100% brushed cashmere wide wrap scarf neatly draped showing soft eyelash fringe ends",
        "olive stripes, brown plaid, knit beanie",
    ),
    "tactile-braided-leather-belt.png": (
        "accessory",
        "dark espresso brown artisanal woven braided full-grain leather belt coiled neatly showing intricate woven leather texture and brushed silver buckle",
        "smooth unbraided leather strap, canvas belt",
    ),

    # --- JEWELRY & CHOKERS (8 items) ---
    "brushed-gold-cuff-bracelet.png": (
        "jewelry",
        "minimalist sculptural wide brushed 18k gold satin-finish open slip-on cuff bangle bracelet, smooth solid metal",
        "beaded bracelet, pearls, chain clasp",
    ),
    "gold-chain-choker.png": (
        "jewelry",
        "luxury polished 18k warm gold rounded curb-link chain choker necklace laid in a clean circular arc, realistic gleaming gold metal reflections",
        "flat cartoon drawing, pendant, silver",
    ),
    "gold-hoop-earrings-and-snoopy-pin.png": (
        "jewelry",
        "pair of polished 18k gold medium hoop earrings arranged neatly beside a small cute white-and-black Snoopy beagle hard-enamel gold-trimmed lapel pin",
        "silver flower studs, diamonds, necklace",
    ),
    "gold-hoop-earrings.png": (
        "jewelry",
        "pair of classic sculpted 18k yellow gold medium tubular hoop earrings with hinged click closures, studio jewelry macro photography",
        "diamond dangle drops, silver, studs",
    ),
    "minimalist-silver-signet-ring.png": (
        "jewelry",
        "minimalist recycled 925 sterling silver signet ring with a smooth brushed flat oval signet top face, solid silver band, zero gemstones",
        "diamond engagement ring, gemstones, gold",
    ),
    "plain-chain-choker.png": (
        "jewelry",
        "sleek polished 925 sterling silver curb-link chain choker necklace arranged in a clean circular collar arc, studio macro jewelry photo",
        "flat cartoon drawing, gold, gemstones",
    ),
    "purple-accent-chain-choker.png": (
        "jewelry",
        "polished sterling silver link chain choker necklace accented along the front with five dangling faceted amethyst-purple crystal teardrop charms, studio jewelry photography",
        "flat cartoon drawing, gold chain",
    ),
    "silver-moon-pendant-and-choker.png": (
        "jewelry",
        "gothic-chic soft black velvet ribbon choker collar necklace suspending a polished sterling silver crescent moon charm pendant at the center",
        "spiral ring, diamond brooch, gold",
    ),
    "spiked-choker.png": (
        "jewelry",
        "edgy matte onyx-black smooth vegan leather punk choker collar necklace studded evenly around the band with polished metallic silver cone spikes and silver buckle",
        "flat cartoon illustration, dog leash, gold",
    ),
}


def build_prompts(kind: str, desc: str, extra_neg: str) -> Tuple[str, str]:
    base_neg = (
        "person, human, model, face, head, hands, arms, legs, feet, skin, mannequin head, "
        "wooden hanger, clothes hanger, price tag, text, watermark, signature, brand logo, "
        "Nike swoosh, Puma, Adidas, Reebok, split image, collage, multiple angles, blurry, "
        "cropped out of frame, dark background, grey shadow block, noisy background, cartoon, 2d illustration"
    )
    neg = f"{extra_neg}, {base_neg}" if extra_neg else base_neg

    if kind == "shoe":
        pos = (
            f"isolated single {desc}, side three-quarter studio product photo "
            "centered on pure solid white background, luxury footwear catalog, entire shoe in frame, sharp leather texture"
        )
    elif kind == "garment":
        pos = (
            f"isolated {desc}, invisible mannequin front flat-lay studio product photo "
            "centered on pure solid white background, luxury apparel catalog, full garment collar to hem in frame, no hanger"
        )
    elif kind == "jewelry":
        pos = (
            f"isolated {desc}, macro studio jewelry product photo centered on pure solid white background, "
            "fine jewelry catalog, entire piece in frame, crisp metallic reflections"
        )
    else:
        pos = (
            f"isolated {desc}, front studio product photo centered on pure solid white background, "
            "luxury accessories catalog, entire item in frame, sharp realistic texture"
        )
    return pos, neg


def decontaminate_and_crop(rgb_img: Image.Image, alpha_np: np.ndarray, pad: int = 24, max_side: int = 720) -> Image.Image:
    """Remove white background halo on semi-transparent edge pixels and tightly crop."""
    rgb = np.array(rgb_img.convert("RGB"), dtype=np.float32)
    a = np.clip(alpha_np, 0.0, 1.0)

    # Clean sparse dust outside primary connected foreground
    a_clean = np.where(a < 0.06, 0.0, a)
    a_clean = np.where(a_clean > 0.96, 1.0, a_clean)

    # Unpremultiply against white (255,255,255) on semi-transparent boundary pixels to kill white fringe
    edge = (a_clean > 0.06) & (a_clean < 0.94)
    if np.any(edge):
        a_exp = a_clean[..., None]
        unwhite = (rgb - (1.0 - a_exp) * 255.0) / np.maximum(a_exp, 0.22)
        rgb = np.where(edge[..., None], np.clip(unwhite, 0.0, 255.0), rgb)

    rgba = np.zeros((rgb.shape[0], rgb.shape[1], 4), dtype=np.uint8)
    rgba[..., :3] = np.clip(rgb, 0, 255).astype(np.uint8)
    rgba[..., 3] = np.clip(a_clean * 255.0, 0, 255).astype(np.uint8)

    # Zero out RGB on completely transparent pixels for smaller PNG size & clean bilinear sampling
    transparent = rgba[..., 3] == 0
    rgba[transparent, :3] = 0

    ys, xs = np.where(rgba[..., 3] > 20)
    if len(xs) == 0 or len(ys) == 0:
        # Fallback if BiRefNet missed ultra-white item on white background: use luminance + saturation distance from pure white
        rgb_u8 = np.array(rgb_img.convert("RGB"), dtype=np.float32)
        dist = np.max(255.0 - rgb_u8, axis=-1)
        mask_fb = (dist > 8.0).astype(np.float32)
        mask_pil = Image.fromarray((mask_fb * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))
        a_fb = np.array(mask_pil, dtype=np.float32) / 255.0
        rgba[..., :3] = rgb_u8.astype(np.uint8)
        rgba[..., 3] = (np.clip(a_fb, 0, 1) * 255).astype(np.uint8)
        ys, xs = np.where(rgba[..., 3] > 20)

    if len(xs) > 0 and len(ys) > 0:
        x0, x1 = int(xs.min()), int(xs.max()) + 1
        y0, y1 = int(ys.min()), int(ys.max()) + 1
        cropped = Image.fromarray(rgba, mode="RGBA").crop((x0, y0, x1, y1))
    else:
        cropped = Image.fromarray(rgba, mode="RGBA")

    # Scale inner subject so max side with 2*pad fits <= max_side
    inner_max = max_side - 2 * pad
    if max(cropped.width, cropped.height) > inner_max:
        cropped.thumbnail((inner_max, inner_max), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (cropped.width + 2 * pad, cropped.height + 2 * pad), (0, 0, 0, 0))
    canvas.paste(cropped, (pad, pad), cropped)
    return canvas


def main() -> None:
    import sys
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    skip_boots = "--skip-boots" in sys.argv[1:]
    only_slugs = set(args) if args else None
    items = [
        (fn, spec)
        for fn, spec in sorted(ITEMS_TO_REGENERATE.items())
        if (only_slugs is None or fn in only_slugs or fn.replace(".png", "") in only_slugs)
        and not (skip_boots and fn == "black-pointed-toe-ankle-boots.png")
    ]
    print(f"Target items to regenerate: {len(items)}")
    if not items:
        return

    t0 = time.time()
    from diffusers import DPMSolverSinglestepScheduler, StableDiffusionXLPipeline

    print("Loading SG161222/RealVisXL_V5.0_Lightning on CUDA fp16...")
    pipe = StableDiffusionXLPipeline.from_pretrained(
        "SG161222/RealVisXL_V5.0_Lightning",
        torch_dtype=torch.float16,
        variant="fp16",
        local_files_only=True,
    ).to("cuda")
    pipe.scheduler = DPMSolverSinglestepScheduler.from_config(
        pipe.scheduler.config,
        use_karras_sigmas=True,
    )
    pipe.set_progress_bar_config(disable=True)

    raw_rgb_images: Dict[str, Image.Image] = {}
    batch_size = 4
    for i in range(0, len(items), batch_size):
        chunk = items[i : i + batch_size]
        pos_list = []
        neg_list = []
        gens = []
        for j, (fn, (kind, desc, extra_neg)) in enumerate(chunk):
            pos, neg = build_prompts(kind, desc, extra_neg)
            pos_list.append(pos)
            neg_list.append(neg)
            seed = 20260401 + (sum(ord(c) * (idx_c + 1) for idx_c, c in enumerate(fn)) % 100000)
            gens.append(torch.Generator(device="cuda").manual_seed(seed))

        with torch.inference_mode():
            out = pipe(
                prompt=pos_list,
                negative_prompt=neg_list,
                width=768,
                height=768,
                num_inference_steps=6,
                guidance_scale=1.9,
                generator=gens,
            ).images

        for (fn, _), im in zip(chunk, out):
            raw_rgb_images[fn] = im
        done = min(i + batch_size, len(items))
        if done % 10 == 0 or done == len(items):
            print(f"  Generated {done}/{len(items)} raw studio photos ({time.time() - t0:.1f}s)")

    # Free SDXL VRAM before loading BiRefNet_lite
    del pipe
    gc.collect()
    torch.cuda.empty_cache()

    print("Loading ZhengPeng7/BiRefNet_lite for precision RGBA segmentation...")
    from transformers import AutoModelForImageSegmentation

    birefnet = AutoModelForImageSegmentation.from_pretrained(
        "ZhengPeng7/BiRefNet_lite",
        trust_remote_code=True,
        local_files_only=True,
    ).to("cuda").eval()

    tfm = transforms.Compose([
        transforms.Resize((1024, 1024)),
        transforms.ToTensor(),
        transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
    ])

    WARDROBE_DIR.mkdir(parents=True, exist_ok=True)
    for idx, (fn, _) in enumerate(items, 1):
        rgb_im = raw_rgb_images[fn]
        inp = tfm(rgb_im).unsqueeze(0).to("cuda")
        with torch.inference_mode():
            preds = birefnet(inp)[-1].sigmoid()
            mask = F.interpolate(
                preds,
                size=(rgb_im.height, rgb_im.width),
                mode="bilinear",
                align_corners=False,
            )[0, 0].cpu().numpy()

        # If stark-white item on white studio background produced too small a mask, combine with studio background color difference
        fg_coverage = float((mask > 0.2).mean())
        if fg_coverage < 0.04:
            arr = np.array(rgb_im, dtype=np.float32)
            # Estimate border background RGB
            border = np.concatenate([arr[0, :], arr[-1, :], arr[:, 0], arr[:, -1]], axis=0)
            bg_rgb = np.median(border, axis=0)
            diff = np.linalg.norm(arr - bg_rgb[None, None, :], axis=-1)
            fb_mask = np.clip((diff - 7.0) / 14.0, 0.0, 1.0)
            fb_pil = Image.fromarray((fb_mask * 255).astype(np.uint8)).filter(ImageFilter.MedianFilter(5))
            mask = np.maximum(mask, np.array(fb_pil, dtype=np.float32) / 255.0)

        cutout = decontaminate_and_crop(rgb_im, mask, pad=24, max_side=720)
        out_path = WARDROBE_DIR / fn
        cutout.save(out_path, format="PNG", optimize=True)
        if idx % 20 == 0 or idx == len(items):
            print(f"  Segmented & saved {idx}/{len(items)} RGBA cutouts ({time.time() - t0:.1f}s)")

    print(f"Done! Regenerated {len(items)} wardrobe assets in {time.time() - t0:.1f}s.")


if __name__ == "__main__":
    main()
