// Printing / fitting quantity and ₹ each for every product, from the admin's sheet
// "UJP Item Names With Printing and Fitting Count and Charge".
// key = product name with only letters and digits, lower case → [printing qty, printing ₹ each, fitting qty, fitting ₹ each]
// null = the sheet leaves it blank: the admin must type the counts before a price is worked out.
export const ITEM_CHARGES = {
  "crystalroundbox": null, // Crystal Round Box
  "magentadiamondbox": null, // Magenta Diamond Box
  "emeralddiamondbox": null, // Emerald Diamond Box
  "creamroundbox": null, // Cream Round Box
  "aryaringbeet": [2, 80, 2, 80], // Arya Ring(Beet)
  "aryaringcherry": [2, 80, 2, 80], // Arya Ring(Cherry)
  "aryaringsw": [2, 80, 2, 80], // Arya Ring(S.W)
  "aryaring": [2, 80, 2, 80], // Arya Ring
  "babyopentypecream": null, // Baby Open Type (Cream)
  "casinoringcream": [2, 80, 2, 80], // Casino Ring(Cream)
  "casinoringgold": [2, 80, 2, 80], // Casino Ring(Gold)
  "diamondringbig": [1, 80, 1, 80], // Diamond Ring(Big)
  "diamondringsmall": [1, 80, 1, 80], // Diamond Ring(Small)
  "glasstopring": null, // Glass Top Ring
  "glitterringbeet": null, // Glitter Ring(Beet)
  "jazzringblue": [2, 80, 2, 80], // Jazz Ring(Blue)
  "jazzringcherry": [2, 80, 2, 80], // Jazz Ring(Cherry)
  "jazzringcofeebro": [2, 80, 2, 80], // Jazz Ring(Cofee Bro)
  "jazzringcream": [2, 80, 2, 80], // Jazz Ring(Cream)
  "jazzringdarkgreen": [2, 80, 2, 80], // Jazz Ring(Dark Green)
  "jazzringdarkgreenclosed": [2, 80, 2, 80], // Jazz Ring(Dark Green-Closed)
  "jazzringolivegreen": [2, 80, 2, 80], // Jazz Ring(Olive Green)
  "jazzringpgreen": [2, 80, 2, 80], // Jazz Ring(P.Green)
  "jazzringpink": [2, 80, 2, 80], // Jazz Ring(Pink)
  "jazzringsw": [2, 80, 2, 80], // Jazz Ring(S.W)
  "jazzring": [2, 80, 2, 80], // Jazz Ring
  "kajanaringgold": [2, 80, 2, 80], // Kajana Ring(Gold)
  "kajanaringpink": [2, 80, 2, 80], // Kajana Ring(Pink)
  "kiaringcream": [2, 80, 2, 80], // Kia Ring(Cream)
  "medrings": [1, 80, 0, 0], // Med Rings
  "opentypering": [1, 80, 0, 0], // Open Type Ring
  "opentyperings": [1, 80, 0, 0], // Open Type Rings
  "opentypecreambottom": [1, 80, 0, 0], // Open Type(Cream Bottom)
  "opentypecream": [1, 80, 0, 0], // Open Type(Cream)
  "opentypepink": [1, 80, 0, 0], // Open Type(Pink)
  "opentype": [1, 80, 0, 0], // Open Type
  "rioring": [2, 80, 2, 80], // Rio Ring
  "rioringpink": [2, 80, 2, 80], // Rio Ring(Pink)
  "sortinringmaroon": [1, 80, 0, 0], // Sortin Ring(Maroon)
  "sparkringbeet": [2, 80, 2, 80], // Spark Ring(Beet)
  "sparkringgreen": [2, 80, 2, 80], // Spark Ring(Green)
  "sparkringpink": [2, 80, 2, 80], // Spark Ring(Pink)
  "tulasiringpeagreen": [2, 80, 2, 80], // Tulasi Ring(Pea Green)
  "tulasiringrubyred": [2, 80, 2, 80], // Tulasi Ring(Ruby Red)
  "magentaroundbox": null, // Magenta Round Box
  "crystalroundpresentation": null, // Crystal Round Presentation
  "ivoryjaalipatternbox": null, // Ivory Jaali-Pattern Box
  "blushroundbox": null, // Blush Round Box
  "arjkammalcherry": [2, 80, 2, 80], // ARJ Kammal(Cherry)
  "aryakammalbeet": [2, 80, 2, 80], // Arya Kammal(Beet)
  "aryakammalcherryred": [2, 80, 2, 80], // Arya Kammal(Cherry Red)
  "aryakammalcream": [2, 80, 2, 80], // Arya Kammal(Cream)
  "aryakammalgreen": [2, 80, 2, 80], // Arya Kammal(Green)
  "aryakammalsw": [2, 80, 2, 80], // Arya Kammal(S.W)
  "casinokammalcream": [2, 80, 2, 80], // Casino Kammal(Cream)
  "casinokammalgold": [2, 80, 2, 80], // Casino Kammal(Gold)
  "casinokammalpink": [2, 80, 2, 80], // Casino Kammal(Pink)
  "csinokammalpink": [2, 80, 2, 80], // Csino Kammal(Pink)
  "diamondkammalbig": [1, 80, 0, 0], // Diamond Kammal(Big)
  "elitekammal": [1, 80, 1, 80], // Elite Kammal
  "galaxykammalcream": [2, 80, 2, 80], // Galaxy Kammal(Cream)
  "jazzkammalbeet": [2, 80, 2, 80], // Jazz Kammal(Beet)
  "jazzkammalblue": [2, 80, 2, 80], // Jazz Kammal(Blue)
  "jazzkammalcherry": [2, 80, 2, 80], // Jazz Kammal(Cherry)
  "jazzkammalcream": [2, 80, 2, 80], // Jazz Kammal(Cream)
  "jazzkammaldgreen": [2, 80, 2, 80], // Jazz Kammal(D.Green)
  "jazzkammalolivegreen": [2, 80, 2, 80], // Jazz Kammal(Olive Green)
  "jazzkammalpink": [2, 80, 2, 80], // Jazz Kammal(Pink)
  "jazzkammalsw": [2, 80, 2, 80], // Jazz Kammal(S.W)
  "kulzarkammalgt": [1, 80, 1, 80], // Kulzar Kammal(G.T)
  "kulzarkammal": [1, 80, 1, 80], // Kulzar Kammal
  "larakammalsw": [2, 80, 2, 80], // Lara Kammal(S.W)
  "leolammalpink": [2, 80, 2, 80], // Leo Lammal(Pink)
  "maxkammalcherryred": [1, 80, 1, 80], // Max Kammal(Cherry Red)
  "maxkammal": [1, 80, 1, 80], // Max Kammal
  "maxtatakammal": [1, 80, 1, 80], // Max Tata Kammal
  "newtatakammal": [1, 80, 1, 80], // New Tata Kammal
  "riokammal": [2, 80, 2, 80], // Rio Kammal
  "riokammalcherryred": [2, 80, 2, 80], // Rio Kammal(Cherry Red)
  "riokammalpink": [2, 80, 2, 80], // Rio Kammal(Pink)
  "royalkammalpink": [2, 80, 2, 80], // Royal Kammal(Pink)
  "sparkkammalgreen": [2, 80, 2, 80], // Spark Kammal(Green)
  "sparkkammalpink": [2, 80, 2, 80], // Spark Kammal(Pink)
  "tatakammalmettalic": [1, 80, 1, 80], // Tata Kammal(Mettalic)
  "tatamedkammalcream": [1, 80, 1, 80], // Tata Med Kammal(Cream)
  "aryajimikibeet": [2, 80, 2, 80], // Arya Jimiki(Beet)
  "aryajimikicherryred": [2, 80, 2, 80], // Arya Jimiki(Cherry Red)
  "aryajimikicream": [2, 80, 2, 80], // Arya jimiki(Cream)
  "casinojimikicream": [2, 80, 2, 80], // Casino Jimiki(Cream)
  "casinojimikigold": [2, 80, 2, 80], // Casino Jimiki(Gold)
  "jazzjimikibeet": [2, 80, 2, 80], // Jazz Jimiki(Beet)
  "jazzjimikicherryred": [2, 80, 2, 80], // Jazz Jimiki(Cherry Red)
  "jazzjimikiolivegreen": [2, 80, 2, 80], // Jazz Jimiki(Olive Green)
  "jazzjimikipurple": [2, 80, 2, 80], // Jazz Jimiki(Purple)
  "jazzjimikisw": [2, 80, 2, 80], // Jazz Jimiki(S.W)
  "kiajimikicream": [2, 80, 2, 80], // Kia Jimiki(Cream)
  "maxtatajimikisw": [1, 80, 1, 80], // Max Tata Jimiki(S.W)
  "newtatajimikisw": [1, 80, 1, 80], // New Tata Jimiki(S.W)
  "riojimikipink": [2, 80, 2, 80], // Rio Jimiki(Pink)
  "riojimiki": [2, 80, 2, 80], // Rio Jimiki
  "tulasijimikipeagreen": [2, 80, 2, 80], // Tulasi Jimiki(Pea Green)
  "tulasijimikirubyred": [2, 80, 2, 80], // Tulasi Jimiki(Ruby Red)
  "allnazia": [1, 80, 1, 80], // All Nazia
  "fnaziacream": [1, 80, 1, 80], // F.Nazia(Cream)
  "fnaziatsred": [1, 80, 1, 80], // F.Nazia(T.S Red)
  "fnazia": [1, 80, 1, 80], // F.Nazia
  "inoxnaziapgreen": [1, 80, 1, 80], // Inox Nazia(P.Green)
  "aryachainred": [2, 80, 2, 80], // Arya Chain(Red)
  "aryachainsw": [2, 80, 2, 80], // Arya Chain(S.W)
  "jazzchainred": [2, 80, 2, 80], // Jazz Chain(Red)
  "jazzchainsw": [2, 80, 2, 80], // Jazz Chain(S.W)
  "riochainpink": [2, 80, 2, 80], // Rio Chain(Pink)
  "riochainsw": [2, 80, 2, 80], // Rio Chain(S.W)
  "aryabanglebeet": [2, 80, 2, 80], // Arya Bangle(Beet)
  "aryabanglejimikibeet": [2, 80, 2, 80], // Arya Bangle(Jimiki)(Beet)
  "aryabanglered": [2, 80, 2, 80], // Arya Bangle(Red)
  "aryabanglesw": [2, 80, 2, 80], // Arya Bangle(S.W)
  "inox3asw": [1, 80, 1, 80], // Inox 3A(S.W)
  "jazzbanglecherryred": [2, 80, 2, 80], // Jazz Bangle(Cherry Red)
  "jazzbangle": [2, 80, 2, 80], // Jazz Bangle
  "riobanglepink": [2, 80, 2, 80], // Rio Bangle(Pink)
  "skminicream": [1, 80, 1, 80], // S.K.Mini(Cream)
  "aliroundbabypink": [1, 80, 1, 80], // Ali Round(Baby Pink)
  "jazzno5sw": [1, 80, 1, 80], // Jazz No.5(S.W)
  "aiswarya1x4sw": [4, 80, 4, 80], // Aiswarya 1X4(S.W)
  "arya1x4cherryred": [4, 80, 4, 80], // Arya 1X4(Cherry Red)
  "arya1x4sw": [4, 80, 4, 80], // Arya 1X4(S.W)
  "audi1x4blue": [4, 80, 4, 80], // Audi 1X4(Blue)
  "audi1x4cherryred": [4, 80, 4, 80], // Audi 1X4(Cherry Red)
  "audi1x4pink": [4, 80, 4, 80], // Audi 1X4(Pink)
  "jazz1x2cherryred": [4, 80, 4, 80], // Jazz 1X2(Cherry Red)
  "jazz1x4beet": [4, 80, 4, 80], // Jazz 1X4(Beet)
  "jazz1x4blue": [4, 80, 4, 80], // Jazz 1X4(Blue)
  "jazz1x4cherryred": [4, 80, 4, 80], // Jazz 1X4(Cherry Red)
  "jazz1x4cofeebro": [4, 80, 4, 80], // Jazz 1X4(Cofee Bro)
  "jazz1x4cream": [4, 80, 4, 80], // Jazz 1X4(Cream)
  "jazz1x4pgreen": [4, 80, 4, 80], // Jazz 1X4(P.Green)
  "jazz1x4pink": [4, 80, 4, 80], // Jazz 1X4(Pink)
  "jazz1x4purple": [4, 80, 4, 80], // Jazz 1X4(Purple)
  "jazz1x4sw": [4, 80, 4, 80], // Jazz 1X4(S.W)
  "jothika1x4cream": [4, 80, 4, 80], // Jothika 1X4(Cream)
  "jothika1x4sw": [4, 80, 4, 80], // Jothika 1X4(S.W)
  "jothika1x4pink": [4, 80, 4, 80], // Jothika 1X4(pink)
  "kia1x4beet": [4, 80, 4, 80], // Kia 1X4(Beet)
  "kia1x4cream": [4, 80, 4, 80], // Kia 1X4(Cream)
  "kia1x4hw": [4, 80, 4, 80], // Kia 1X4(H.W)
  "12x4fullvelvet": [1, 5, 0, 0], // 12X4 Full Velvet
  "12x4sortincalcutta": [1, 5, 0, 0], // 12X4 Sortin Calcutta
  "12x6napazipclosed": [1, 5, 0, 0], // 12X6 Napa Zip Closed
  "12x6napazipopen": [1, 5, 0, 0], // 12X6 Napa Zip Open
  "12x6napazip": [1, 5, 0, 0], // 12X6 Napa Zip
  "12x6sortincalcutta": [1, 5, 0, 0], // 12X6 Sortin Calcutta
  "15x6sortincalcutta": [1, 5, 0, 0], // 15X6 Sortin  Calcutta
  "7x6kalka": [1, 5, 0, 0], // 7X6 Kalka
  "7x6napazip": [1, 5, 0, 0], // 7X6 Napa Zip
  "7x6napazipopen": [1, 5, 0, 0], // 7X6 Napa Zip Open
  "7x6sortincalcutta": [1, 5, 0, 0], // 7X6 Sortin  Calcutta
  "8x7sortincalcutta": [1, 5, 0, 0], // 8X7 Sortin Calcutta
  "7x6kalkachokerfront": [1, 5, 0, 0], // 7X6 Kalka Choker Front
  "7x6kalkachokeropened": [1, 5, 0, 0], // 7X6 Kalka Choker Opened
  "7x6kalkachoker": [1, 5, 0, 0], // 7X6 Kalka Choker
  "8x8kalkachoker": [1, 5, 0, 0], // 8X8 Kalka Choker
  "16x19shopper": null, // 16X19 Shopper
  "9x12dcut": null, // 9X12 D-Cut
  "9x12dcutivory": null, // 9X12 D-Cut Ivory
  "handlebagwobox": [1, 5, 0, 0], // Handle Bag W.O Box
  "handlebagyellowred": [1, 5, 0, 0], // Handle Bag(Yellow & Red)
  "handlebags": [1, 5, 0, 0], // Handle Bags
  "shopperbagsideviewredivory": null, // Shopper Bag  Side View(Red & Ivory)
  "shopperbagredivory": null, // Shopper Bag (Red & Ivory)
  "dotpouchclosed": [1, 5, 0, 0], // Dot Pouch Closed
  "dotpouch": [1, 5, 0, 0], // Dot Pouch
  "netpouch": [1, 5, 0, 0], // Net Pouch
  "starpouch": [1, 5, 0, 0], // Star Pouch
  "16x10rollfullvelvet": [1, 5, 0, 0], // 16X10 Roll (Full Velvet)
  "16x10rollclosedfullvelvet": [1, 5, 0, 0], // 16X10 Roll Closed (Full Velvet)
  "ninox1x4red": [4, 80, 4, 80], // N. Inox 1X4 Red
  "ninox1x4sandal": [4, 80, 4, 80], // N. Inox 1X4 Sandal
  "ninox1x4pink": [4, 80, 4, 80], // N. Inox 1X4 Pink
  "ninox1x4cream": [4, 80, 4, 80], // N. Inox 1X4 Cream
  "ninox1x4blue": [4, 80, 4, 80], // N. Inox 1X4 Blue
  "flowernasiacream": [1, 80, 1, 80], // Flower Nasia Cream
  "flowerzeroblue": [1, 80, 1, 80], // Flower Zero Blue
  "flowerzerogreen": [1, 80, 1, 80], // Flower Zero Green
  "flowerzerocream": [1, 80, 1, 80], // Flower Zero Cream
  "flowerzeropink": [1, 80, 1, 80], // Flower Zero Pink
  "flowerzerobeet": [1, 80, 1, 80], // Flower Zero Beet
  "jazzkamalred": [2, 80, 2, 80], // Jazz Kamal Red
  "jazzkamalsandal": [2, 80, 2, 80], // Jazz Kamal Sandal
  "aryakamalsandal": [2, 80, 2, 80], // Arya Kamal Sandal
  "aryakamalred": [2, 80, 2, 80], // Arya Kamal Red
  "r15kamalsandal": [2, 80, 2, 80], // R15 Kamal Sandal
  "r15kamalred": [2, 80, 2, 80], // R15 Kamal Red
  "r15smallchainsandal": [2, 80, 2, 80], // R15 Small Chain Sandal
  "r15smallchainred": [2, 80, 2, 80], // R15 Small Chain Red
  "r15kamalpink": [2, 80, 2, 80], // R15 Kamal Pink
  "tulsiringred": [2, 80, 2, 80], // Tulsi Ring Red
  "tulsijimikigreen": [2, 80, 2, 80], // Tulsi Jimiki Green
  "ninoxno1sandal": [1, 80, 1, 80], // N. Inox No.1 Sandal
  "tulsijimikired": [2, 80, 2, 80], // Tulsi Jimiki Red
  "jazzkamalpink": [2, 80, 2, 80], // Jazz Kamal Pink
  "7x6dc": [1, 5, 0, 0], // 7X6 D/C
};
