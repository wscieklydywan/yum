-- Unify menu product descriptions: consistent concise length (~55-90 chars),
-- appetizing ingredient phrasing, zero tautologies, zero gramatures/volumes/emojis.

UPDATE menu_products SET
  description = 'Podwójna wołowina smash z wtopionym cheddarem, piklami, czerwoną cebulą i sosem klonowo-musztardowym.'
WHERE lower(name) = 'super ser smash';

UPDATE menu_products SET
  description = 'Podwójna wołowina 100%, placki ziemniaczane, bekon, sałata lodowa, sos ranch i burgerowy.'
WHERE lower(name) = 'big boy swojak';

UPDATE menu_products SET
  description = 'Wołowina 100%, pieczarki smażone na maśle, świeża rukola i łagodny sos miodowy.'
WHERE lower(name) = 'bosski';

UPDATE menu_products SET
  description = 'Wołowina 100%, dużo chrupiącego bekonu, ser cheddar, świeża sałata i relish bekonowy.'
WHERE lower(name) = 'baconation';

UPDATE menu_products SET
  description = 'Wołowina 100%, chrupiące krążki cebulowe, ser cheddar i relish z karmelizowanej cebulki.'
WHERE lower(name) = 'o yummy';

UPDATE menu_products SET
  description = 'Wołowina 100%, dwa rodzaje roztopionego sera, świeża sałata, pikle i sos burgerowy.'
WHERE lower(name) = 'sertastic';

UPDATE menu_products SET
  description = 'Wołowina 100%, ser cheddar, placki hash brown, pomidor, sałata, pikle i czerwona cebula.'
WHERE lower(name) = 'farmer boy';

UPDATE menu_products SET
  description = 'Wołowina 100%, chrupiący bekon, ser cheddar, świeży pomidor, cebulka i ogórki piklowe.'
WHERE lower(name) = 'yumtastic';

UPDATE menu_products SET
  description = 'Bułka krojona na trzy części, podwójna wołowina, ser cheddar, sałata lodowa i sos autorski.'
WHERE lower(name) = 'big boy';

UPDATE menu_products SET
  description = 'Bułka krojona na trzy części, podwójna wołowina, ser cheddar, chrupiący bekon i sos burgerowy.'
WHERE lower(name) = 'big boy bacon';

UPDATE menu_products SET
  description = 'Wołowina 100%, ser wędzony, smażona cebulka, pikle, rukola, żurawina i kiełbasa z cielęciną.'
WHERE lower(name) = 'baca boy';

UPDATE menu_products SET
  description = 'Grillowany placek tortilli, wołowina 100%, roztopiony ser, świeży pomidor i chrupiąca sałata.'
WHERE lower(name) = 'taco burger';

UPDATE menu_products SET
  description = 'Panierowany ser cheddar, wołowina 100%, ser, bekon, sałata, prażona cebulka i sos Sztoser.'
WHERE lower(name) = 'sztoser';

UPDATE menu_products SET
  description = 'Panierowany ser cheddar, wołowina 100%, ser, bekon, sałata, prażona cebulka i sos kurkowy.'
WHERE lower(name) = 'sztoser kurka';

UPDATE menu_products SET
  description = 'Panierowany ser cheddar, wołowina 100%, ser, bekon, sałata, prażona cebulka i pikantny sos Sztoser.'
WHERE lower(name) = 'sztoser hot';

UPDATE menu_products SET
  description = 'Panierowany ser cheddar, wołowina 100%, ser cheddar, bekon, sałata, sos Sztoser i żurawinowy.'
WHERE lower(name) = 'sztoser żurawina';

UPDATE menu_products SET
  description = 'Wołowina 100% w mniejszej bułce, chrupiące krążki cebulowe, ser cheddar, ogórek i sos burgerowy.'
WHERE id = 'o-yummy-junior-8fdee0';

UPDATE menu_products SET
  description = 'Ręcznie panierowane polędwiczki z kurczaka, świeża sałata, pomidor i sosy majonezowe.'
WHERE lower(name) = 'chicko';

UPDATE menu_products SET
  description = 'Świeża sałata, polędwiczki z kurczaka, bekon, jajko, pomidorki cherry, ser i sos miodowo-musztardowy.'
WHERE lower(name) = 'chicken club salad';

UPDATE menu_products SET
  description = 'Świeża sałata, polędwiczki z kurczaka, pomidorki cherry, ser, grzanki pszenne i sos czosnkowy.'
WHERE lower(name) = 'garlic & herb';

UPDATE menu_products SET
  description = 'Złociste kawałki soczystego kurczaka w delikatnej, chrupiącej panierce smażone na bieżąco.'
WHERE lower(name) = 'nuggetsy';

UPDATE menu_products SET
  description = 'Panierowane polędwiczki w glazurze BBQ, ser, bekon, czerwona cebula, sałata, sos BBQ i hot majo.'
WHERE lower(name) IN ('chcko bbq', 'chicko bbq');

UPDATE menu_products SET
  description = 'Panierowane polędwiczki w glazurze miodowo-pikantnej, pikle, sałata, sos słodko-kwaśny i hot majo.'
WHERE lower(name) = 'chicko hot&sweet';

UPDATE menu_products SET
  description = 'Soczysta polędwiczka z kurczaka w chrupiącej, ręcznie robionej panierce.'
WHERE lower(name) = 'polędwiczka';

UPDATE menu_products SET
  description = 'Burger z panierowanym kurczakiem w glazurze BBQ, bekonem i serem podawany z chrupiącymi frytkami.'
WHERE lower(name) = 'chicko bbq + frytki';

UPDATE menu_products SET
  description = 'Burger z kurczakiem w glazurze miodowo-pikantnej i piklami podawany z chrupiącymi frytkami.'
WHERE lower(name) = 'chicko hot&sweet + frytki';

UPDATE menu_products SET
  description = 'Klasyczny burger z panierowanymi polędwiczkami, sałatą i pomidorem podawany z frytkami.'
WHERE lower(name) = 'chicko + frytki';

-- Frytki & dodatki: clear weight-stuffed ingredients array and write appetizing, weight-free descriptions
UPDATE menu_products SET
  description = 'Złociste frytki zapiekane pod warstwą roztopionego tartego sera i wybranym sosem.',
  ingredients = '{}'::text[]
WHERE lower(name) = 'przeładowane frytki';

UPDATE menu_products SET
  description = 'Złociste ziemniaki cięte na cienkie słupki, smażone na chrupko z nutą soli.',
  ingredients = '{}'::text[]
WHERE lower(name) = 'frytki cienkie';

UPDATE menu_products SET
  description = 'Chrupiące spirale ziemniaczane w delikatnie przyprawionej, złocistej panierce.',
  ingredients = '{}'::text[]
WHERE lower(name) = 'frytki kręcone';

UPDATE menu_products SET
  description = 'Krążki świeżej cebuli w chrupiącej, złocistej panierce podawane z wybranym sosem.',
  ingredients = '{}'::text[]
WHERE lower(name) = 'krążki cebulowe';

UPDATE menu_products SET
  description = 'Panierowane paluszki z ciągnącego sera mozzarella podawane z wybranym sosem.',
  ingredients = '{}'::text[]
WHERE lower(name) = 'serki mozzarella';

UPDATE menu_products SET
  description = 'Słodkie frytki ze świeżych batatów smażone na chrupko z odrobiną soli morskiej.',
  ingredients = '{}'::text[]
WHERE lower(name) = 'bataty';

UPDATE menu_products SET
  description = 'Pieczone cząstki ziemniaków w aromatycznym masełku ziołowym o chrupiącej skórce.'
WHERE lower(name) = 'ziołowe ziemniaczki';

-- Sosy: zero gramatures/ml
UPDATE menu_products SET description = 'Gęsty, klasyczny sos pomidorowy o słodko-wytrawnej nucie do dań i frytek.' WHERE category_id = 'sosy' AND lower(name) = 'ketchup';
UPDATE menu_products SET description = 'Dymny, słodko-wytrawny sos barbecue o głębokim aromacie wędzenia.' WHERE category_id = 'sosy' AND lower(name) = 'bbq';
UPDATE menu_products SET description = 'Kremowy autorski sos z nutą przypraw i drobno siekanego ogórka konserwowego.' WHERE category_id = 'sosy' AND lower(name) = 'burgerowy';
UPDATE menu_products SET description = 'Słodko-pikantny sos łączący łagodną słodycz z wyrazistą nutą papryczek chilli.' WHERE category_id = 'sosy' AND lower(name) = 'słodkie chilli';
UPDATE menu_products SET description = 'Łagodny, aksamitny sos łączący naturalny miód z aromatyczną musztardą.' WHERE category_id = 'sosy' AND lower(name) = 'miodowo-musztardowy';
UPDATE menu_products SET description = 'Aksamitny, śmietankowy sos ze świeżym czosnkiem i nutą aromatycznych ziół.' WHERE category_id = 'sosy' AND lower(name) = 'czosnkowy';
UPDATE menu_products SET description = 'Gładki, kremowy sos o wyrazistym smaku dojrzałego sera cheddar.' WHERE category_id = 'sosy' AND lower(name) = 'serowy';
UPDATE menu_products SET description = 'Klasyczny, aksamitny majonez przygotowany według tradycyjnej receptury.' WHERE category_id = 'sosy' AND lower(name) = 'majonez';
UPDATE menu_products SET description = 'Owocowo-korzenny sos o idealnie zbalansowanym słodko-kwaśnym charakterze.' WHERE category_id = 'sosy' AND lower(name) = 'słodko-kwaśny';
UPDATE menu_products SET description = 'Delikatny, chłodzący sos na bazie śmietany doprawiony świeżymi ziołami.' WHERE category_id = 'sosy' AND lower(name) = 'śmietanowy';
UPDATE menu_products SET description = 'Wyrazisty, ognisty sos stworzony specjalnie dla miłośników pikantnych smaków.' WHERE category_id = 'sosy' AND lower(name) = 'ostry';

-- Vege
UPDATE menu_products SET description = 'Placek z czerwonej fasoli, krążki cebulowe, ser wegański i sosy wegańskie.' WHERE lower(name) = 'ringo';
UPDATE menu_products SET description = 'Roślinny kotlet, ser wegański, pomidor, cebula, pikle, sałata i sosy wegańskie.' WHERE lower(name) = 'vegastic';

-- Napoje: zero (500 ml) / emoji
UPDATE menu_products SET description = 'Orzeźwiający napój cytrynowo-limonkowy przełamany nutą chłodnej mięty lodowej.' WHERE lower(name) = '7up mix mięta lodowa';
UPDATE menu_products SET description = 'Domowa lemoniada z soczystych cytryn i pomarańczy serwowana na zimno.' WHERE lower(name) = 'lemoniada cytrynowo-pomarańczowa';
UPDATE menu_products SET description = 'Klasyczny, mocno gazowany napój o kultowym smaku coli podawany na zimno.' WHERE lower(name) = 'pepsi';
UPDATE menu_products SET description = 'Orzeźwiający, gazowany napój o pełnym smaku coli w wersji całkowicie bez cukru.' WHERE lower(name) = 'pepsi max';
UPDATE menu_products SET description = 'Słodki, mocno musujący napój gazowany o intensywnym smaku soczystych pomarańczy.' WHERE lower(name) = 'mirinda';
UPDATE menu_products SET description = 'Lekki, rześki napój gazowany łączący naturalny smak cytryny i limonki.' WHERE lower(name) = '7up';
UPDATE menu_products SET description = 'Chłodna mrożona herbata z kwiatową nutą czarnego bzu i owocowymi kuleczkami.' WHERE lower(name) = 'bubble ice tea czarny bez';
UPDATE menu_products SET description = 'Chłodna mrożona herbata z soczystym syropem jabłkowym i owocowymi kuleczkami.' WHERE lower(name) = 'bubble ice tea jabłko';
UPDATE menu_products SET description = 'Limitowany, musujący napój pomarańczowy z subtelną nutą zimowych przypraw.' WHERE lower(name) = 'xmas soda';
UPDATE menu_products SET description = 'Orzeźwiająca, owocowa lemoniada o wyrazistym smaku leśnych borówek.' WHERE lower(name) = 'lemoniada leśna borówka';
UPDATE menu_products SET description = 'Orzeźwiający napój cytrynowo-limonkowy ze słodkim syropem poziomkowym.' WHERE lower(name) = '7up mix poziomka';
UPDATE menu_products SET description = 'Musujący napój cytrynowo-limonkowy z egzotycznym syropem z marakui.' WHERE lower(name) = '7up mix marakuja';
UPDATE menu_products SET description = 'Mocno schłodzona, naturalna woda mineralna z delikatnym gazem.' WHERE lower(name) = 'woda mineralna gazowana';
UPDATE menu_products SET description = 'Naturalna woda mineralna bez gazu podawana w idealnej temperaturze.' WHERE lower(name) = 'woda mineralna niegazowana';
UPDATE menu_products SET description = 'Zimne piwo butelkowe o klasycznym smaku serwowane prosto z lodówki.' WHERE lower(name) = 'piwo butelkowe';
UPDATE menu_products SET description = 'Świeżo nalane, mocno schłodzone piwo z beczki o kremowej pianie.' WHERE lower(name) = 'piwo lane';

-- Milkshake
UPDATE menu_products SET description = 'Kremowy koktajl lodowy z kremem i kruszonymi ciasteczkami Lotus, bitą śmietaną i karmelem.' WHERE lower(name) = 'milkshake lotus biscoff';
UPDATE menu_products SET description = 'Koktajl lodowy o smaku ciasteczek Lotus z frużeliną wiśniową, bitą śmietaną i karmelem.' WHERE lower(name) = 'milkshake lotus biscoff wiśnia';
UPDATE menu_products SET description = 'Aksamitny koktajl na bazie prawdziwych lodów w czterech smakach: wanilia, czekolada, toffee lub truskawka.' WHERE lower(name) = 'milkshake';
UPDATE menu_products SET description = 'Aksamitny koktajl na bazie prawdziwych lodów z chrupiącymi kawałkami ciasteczek OREO.' WHERE lower(name) = 'milkshake oreo';
UPDATE menu_products SET description = 'Gęsty koktajl na bazie prawdziwych lodów z oryginalnym kremem orzechowo-czekoladowym Nutella.' WHERE lower(name) = 'milkshake nutella';
UPDATE menu_products SET description = 'Kremowy koktajl lodowy o smaku mlecznej czekolady, orzechów laskowych i chrupiących wafelków.' WHERE lower(name) = 'milkshake kinder bueno';
UPDATE menu_products SET description = 'Korzenny koktajl lodowy z kawałkami pierników, bitą śmietaną i aromatyczną posypką.' WHERE lower(name) = 'świąteczny piernik';

-- Desery: zero gramatures / emojis
UPDATE menu_products SET description = 'Kremowy deser lodowy na bazie mlecznej z kawałkami chrupiących wafelków.' WHERE lower(name) = 'pychotka wafelek';
UPDATE menu_products SET description = 'Kremowy deser lodowy na bazie mlecznej przełamany kawałkami ciasteczek OREO.' WHERE lower(name) = 'pychotka oreo';
UPDATE menu_products SET description = 'Kremowy deser lodowy na bazie mlecznej uzupełniony soczystą frużeliną borówkową.' WHERE lower(name) = 'pychotka borówka';
UPDATE menu_products SET description = 'Chrupiące hiszpańskie pączki posypane cukrem i podawane z sosem czekoladowym.' WHERE lower(name) = 'churros łezka 4szt';
UPDATE menu_products SET description = 'Kremowy deser lodowy na bazie mlecznej z dodatkiem karmelowych ciasteczek Lotus.' WHERE lower(name) = 'pychotka lotus';
UPDATE menu_products SET description = 'Wilgotne, intensywnie kakaowe ciasto wykończone aksamitną polewą z ciemnej czekolady.' WHERE lower(name) = 'ciasto czekoladowe';
UPDATE menu_products SET description = 'Wypiekane na miejscu kruche ciastko maślane z dużymi kawałkami czekolady mlecznej.' WHERE lower(name) = 'ciacho cookie z czekoladą mleczną';
UPDATE menu_products SET description = 'Wypiekane na miejscu kruche ciastko maślane z kawałkami białej czekolady kokosowej.' WHERE lower(name) = 'ciacho cookie z czekoladą białą kokosową';
UPDATE menu_products SET description = 'Wypiekane na miejscu kruche ciastko maślane z kawałkami białej i mlecznej czekolady.' WHERE lower(name) = 'ciacho cookie z mieszaną czekoladą';
UPDATE menu_products SET description = 'Amerykańskie ciastko wypiekane na miejscu z kawałkami białej czekolady i malinami.' WHERE lower(name) = 'ciastko cookie biała czekolada i malina';
UPDATE menu_products SET description = 'Amerykańskie ciastko wypiekane na miejscu z kawałkami czekolady mlecznej i deserowej.' WHERE lower(name) = 'ciastko cookie czekolada';
UPDATE menu_products SET description = 'Zestaw dwóch wypiekanych na miejscu ciastek z białą czekoladą, malinami i mleczną czekoladą.' WHERE lower(name) = 'ciastka cookie dwa smaki';

-- Kawa
UPDATE menu_products SET description = 'Klasyczna, łagodna czarna kawa parzona ze świeżo mielonych ziaren z większą ilością wody.' WHERE lower(name) = 'lungo';
UPDATE menu_products SET description = 'Mocne, esencjonalne espresso ze świeżo mielonych ziaren o głębokiej piance crema.' WHERE lower(name) = 'espresso';
UPDATE menu_products SET description = 'Delikatna kawa mleczna łącząca aromatyczne espresso z aksamitnie spienionym mlekiem.' WHERE lower(name) = 'latte';
UPDATE menu_products SET description = 'Rozgrzewająca klasyczna herbata liściasta parzona na świeżo z wybranymi dodatkami.' WHERE lower(name) = 'herbata';

-- Zestawy
UPDATE menu_products SET description = 'Dwa klasyczne burgery z wołowiną, bekonem, serem cheddar, pomidorem, cebulką i piklami.' WHERE lower(name) = 'dublet yumtastic';
UPDATE menu_products SET description = 'Dwa burgery z ręcznie panierowanymi polędwiczkami, sałatą, pomidorem i sosem majonezowym.' WHERE lower(name) = 'dublet chicko';
UPDATE menu_products SET description = 'Dwa burgery serowe z wołowiną, dwoma rodzajami sera, sałatą, piklami i sosem burgerowym.' WHERE lower(name) = 'dublet sertastic';
UPDATE menu_products SET description = 'Dwa burgery z wołowiną, pieczarkami smażonymi na maśle, rukolą i sosem miodowym.' WHERE lower(name) = 'dublet bosski';
UPDATE menu_products SET description = 'Burger Chicko Junior w komplecie z chrupiącymi frytkami i wybranym zimnym napojem.' WHERE lower(name) = 'nuggetsy 5szt';
UPDATE menu_products SET description = 'Chrupiące polędwiczki z kurczaka, soczyste nuggetsy, porcja cienkich frytek i wybrany sos.' WHERE lower(name) = 'yummy box mały';
UPDATE menu_products SET description = 'Duży zestaw polędwiczek z kurczaka, soczystych nuggetsów, cienkich frytek i wybranych sosów.' WHERE lower(name) = 'yummy box duży';
UPDATE menu_products SET description = 'Dwa mniejsze burgery z wołowiną, serem cheddar, ogórkiem konserwowym i sosem burgerowym.' WHERE lower(name) = 'dublet yummy junior';
UPDATE menu_products SET description = 'Burger z serem wędzonym i żurawiną podawany z ziemniaczkami ziołowymi i napojem Xmas.' WHERE lower(name) = 'zestaw święta u bacy';

-- Hot-dog
UPDATE menu_products SET description = 'Miękka bułka, panierowana w panko parówka z serem, bekon, prażona cebulka i sos ogórkowy.' WHERE lower(name) = 'ubot dog';
UPDATE menu_products SET description = 'Chrupiąca rolada ustrzycka, podsmażana kiełbasa, serki góralskie, rukola, żurawina i sos pomidorowy.' WHERE lower(name) = 'po zbóju!';
UPDATE menu_products SET description = 'Chrupiąca bułka, pieczarki, smażona cebula, dwa rodzaje sera, paluszki mozzarella i prażona cebulka.' WHERE lower(name) = 'serlova';

-- Party box
UPDATE menu_products SET description = 'Imprezowy zestaw z burgerami, krążkami cebulowymi, polędwiczkami, nuggetsami, frytkami i sosami.' WHERE lower(name) = 'party box';
