"""Grams of protein, carbs and fat for the default foods, for the portion in library_seed.DEFAULT_FOODS.

Typical values, rounded like a nutrition label. People can change any of them when they log."""

FOOD_MACROS: dict[str, tuple[float, float, float]] = {
    # Protein
    "Chicken breast": (53, 0, 6), "Chicken breast, grilled": (35, 0, 4), "Chicken thigh, skinless": (28, 0, 13), "Rotisserie chicken, with skin": (28, 0, 15),
    "Ground turkey, 93% lean": (30, 0, 12), "Ground beef, 90% lean": (44, 0, 20), "Ground beef, 80% lean": (29, 0, 19), "Sirloin steak": (50, 0, 15),
    "Ribeye steak": (42, 0, 36), "Pork chop": (45, 0, 16), "Pork tenderloin": (40, 0, 5), "Bacon": (6, 0, 7), "Deli turkey": (10, 2, 1), "Deli ham": (9, 2, 2),
    "Salmon fillet": (38, 0, 21), "Tuna, canned in water": (27, 0, 1), "Tilapia": (44, 0, 4.5), "Cod": (39, 0, 1.5), "Shrimp": (24, 1, 1.5), "Tofu, firm": (21, 4, 10),
    "Black beans": (7.5, 20, 0.5), "Pinto beans": (7.5, 22, 0.5), "Chickpeas": (7, 22, 2), "Lentils": (9, 20, 0.5), "Edamame": (9, 7, 4), "Protein bar": (20, 21, 6),
    "Beef jerky": (10, 5, 2), "Hot dog": (6, 2, 14), "Italian sausage": (13, 3, 18), "Breakfast sausage": (8, 1, 15), "Turkey burger patty": (21, 0, 12),
    "Veggie burger patty": (12, 11, 4), "Meatballs": (13, 7, 13), "Chicken nuggets": (14, 16, 18),
    # Dairy and eggs
    "Egg, large": (6, 0.5, 5), "Hard-boiled egg": (6, 0.5, 5.5), "Fried egg": (6, 0.5, 7), "Egg whites": (13, 1, 0), "Milk, whole": (8, 12, 8), "Milk, 2%": (8, 12, 5),
    "Milk, skim": (8, 12, 0), "Chocolate milk": (8, 26, 5), "Almond milk, unsweetened": (1, 1, 3), "Oat milk": (3, 16, 5), "Greek yogurt": (17, 7, 4),
    "Greek yogurt, nonfat plain": (17, 6, 1), "Yogurt, flavored": (6, 26, 2), "Cottage cheese, 2%": (12, 5, 2.5), "Cheddar cheese": (7, 1, 9.5), "String cheese": (7, 1, 5.5),
    "American cheese": (3, 2, 5), "Shredded cheese": (7, 1, 9), "Parmesan, grated": (3, 1.5, 3), "Cream cheese": (2, 2, 10), "Butter": (0, 0, 11.5), "Sour cream": (1, 1, 5),
    "Half and half": (1, 1, 3.5), "Coffee creamer": (0, 5, 1.5), "Ice cream": (2, 16, 7),
    # Bread, grains and starches
    "White rice": (4, 45, 0.5), "Brown rice": (5, 45, 2), "Quinoa": (8, 39, 3.5), "Couscous": (6, 36, 0.5), "Oatmeal": (5, 27, 2.5), "Instant oatmeal, flavored": (4, 33, 2),
    "Breakfast cereal": (3, 28, 1), "Granola": (7, 36, 13), "Pasta": (8, 43, 1.5), "Whole wheat pasta": (7.5, 37, 1), "Bagel": (11, 55, 1.5), "English muffin": (5, 26, 1),
    "White bread": (2.5, 14, 1), "Whole wheat toast": (4, 14, 1), "Sourdough bread": (5, 23, 1), "Hamburger bun": (4, 23, 2), "Hot dog bun": (4, 20, 1.5),
    "Tortilla": (4, 24, 3.5), "Corn tortilla": (1.5, 11, 0.5), "Pita bread": (5.5, 33, 1), "Pancakes": (5, 28, 5), "Waffles, frozen": (4, 29, 6), "French toast": (5, 16, 7),
    "Biscuit": (3, 22, 9), "Croissant": (5, 26, 12), "Blueberry muffin": (6, 60, 17), "Saltine crackers": (1.5, 11, 1), "Rice cake": (0.5, 7.5, 0.5), "Baked potato": (4, 37, 0),
    "Sweet potato": (2, 27, 0), "Mashed potatoes": (4, 35, 8.5), "Hash brown patty": (1, 15, 8.5), "Corn on the cob": (3, 19, 1.5),
    # Fruit
    "Apple": (0.5, 25, 0.5), "Banana": (1.5, 27, 0.5), "Orange": (1, 15, 0), "Clementine": (0.5, 9, 0), "Strawberries": (1, 12, 0.5), "Blueberries": (1, 21, 0.5),
    "Raspberries": (1.5, 15, 1), "Grapes": (1, 27, 0), "Watermelon": (1, 11.5, 0), "Cantaloupe": (1.5, 13, 0.5), "Pineapple": (1, 22, 0), "Mango": (1.5, 25, 0.5),
    "Peach": (1.5, 14, 0.5), "Pear": (0.5, 27, 0), "Plum": (0.5, 7.5, 0), "Kiwi": (1, 10, 0.5), "Cherries": (1.5, 22, 0), "Raisins": (1, 34, 0), "Dried cranberries": (0, 31, 0.5),
    "Applesauce, unsweetened": (0, 13, 0), "Avocado": (3, 13, 22),
    # Vegetables
    "Broccoli": (4, 11, 0.5), "Mixed salad": (3, 9, 0.5), "Spinach": (2, 2, 0), "Green beans": (2.5, 10, 0), "Carrots": (0.5, 6, 0), "Baby carrots": (0.5, 8, 0),
    "Peas": (4, 11, 0), "Bell pepper": (1, 6, 0.5), "Cucumber": (0.5, 4, 0), "Tomato": (1, 5, 0), "Cauliflower": (2, 5, 0), "Asparagus": (2, 3.5, 0), "Zucchini": (1.5, 4, 0),
    "Brussels sprouts": (4, 11, 1), "Mushrooms": (2, 2, 0), "Onion": (1, 7.5, 0), "Celery": (0.5, 2.5, 0), "Kale, cooked": (2.5, 7, 0.5), "Stir-fry vegetables": (3, 12, 0.5),
    "Coleslaw": (1, 14, 10),
    # Nuts, seeds and fats
    "Peanut butter": (7, 7, 16), "Almond butter": (7, 6, 18), "Almonds": (6, 6, 14), "Walnuts": (4, 4, 18.5), "Cashews": (5, 9, 13), "Peanuts": (7, 5, 14), "Pistachios": (6, 8, 13),
    "Trail mix": (5, 17, 11), "Sunflower seeds": (6, 6, 14), "Chia seeds": (2, 5, 4), "Ground flaxseed": (1.5, 2, 3), "Olive oil": (0, 0, 13.5), "Coconut oil": (0, 0, 13.5),
    "Hummus": (2, 5, 5), "Guacamole": (1, 3, 4.5),
    # Sauces and extras
    "Mayonnaise": (0, 0, 10.5), "Ranch dressing": (0.5, 2, 13.5), "Italian dressing": (0, 3, 7.5), "Honey mustard": (0.5, 7, 10), "Ketchup": (0, 5, 0), "Mustard": (0, 0.5, 0),
    "BBQ sauce": (0, 14, 0), "Soy sauce": (1.5, 1, 0), "Teriyaki sauce": (1, 3, 0), "Salsa": (0.5, 2, 0), "Hot sauce": (0, 0, 0), "Marinara sauce": (2, 10, 2.5),
    "Alfredo sauce": (2, 3, 10), "Pesto": (2, 2, 16), "Gravy": (1, 3, 1.5), "Honey": (0, 17, 0), "Maple syrup": (0, 27, 0), "Pancake syrup": (0, 26, 0), "Jam": (0, 14, 0),
    "Sugar": (0, 4, 0), "Croutons": (1, 5.5, 0.5),
    # Snacks and sweets
    "Potato chips": (2, 15, 10), "Tortilla chips": (2, 19, 6.5), "Pretzels": (3, 23, 1), "Popcorn, air-popped": (3, 19, 1), "Cheese crackers": (3, 17, 8), "Granola bar": (2, 18, 4.5),
    "Rice crispy treat": (1, 17, 2), "Fruit snacks": (0, 19, 0), "Chocolate chip cookie": (1.5, 18, 7), "Brownie": (3, 36, 9), "Glazed donut": (4, 30, 13), "Candy bar": (3, 32, 11),
    "Dark chocolate": (2, 13, 12), "Gummy candy": (1.5, 22, 0), "Apple pie": (3, 43, 15), "Frosted cake": (3, 50, 15), "Cheesecake": (7, 32, 28),
    # Drinks (the rest of the calories in beer, wine, liquor and kombucha is alcohol)
    "Coffee, black": (0.5, 0, 0), "Coffee with milk": (2, 3, 2), "Latte, 2% milk": (12, 18, 7), "Cappuccino": (8, 12, 4), "Iced coffee, sweetened": (1, 32, 3),
    "Tea, unsweetened": (0, 0.5, 0), "Sweet tea": (0, 45, 0), "Orange juice": (2, 26, 0), "Apple juice": (0, 28, 0), "Lemonade": (0, 26, 0), "Soda": (0, 39, 0), "Diet soda": (0, 0, 0),
    "Sparkling water": (0, 0, 0), "Sports drink": (0, 36, 0), "Energy drink": (2, 54, 0), "Energy drink, sugar-free": (0, 2, 0), "Fruit smoothie": (4, 68, 1.5),
    "Protein shake": (30, 5, 2), "Coconut water": (0.5, 10, 0), "Kombucha": (0, 14, 0), "Hot chocolate": (9, 27, 6), "Beer": (1.5, 13, 0), "Light beer": (1, 6, 0),
    "Wine": (0, 4, 0), "Liquor": (0, 0, 0),
    # Home-cooked dishes
    "Scrambled eggs": (13, 2, 15), "Cheese omelet": (25, 3, 27), "Avocado toast": (5, 19, 14), "Peanut butter and jelly sandwich": (13, 48, 17), "Grilled cheese": (14, 30, 25),
    "Turkey sandwich": (23, 34, 13), "Spaghetti with meat sauce": (30, 68, 17), "Chicken stir-fry": (33, 22, 14), "Chicken Alfredo": (40, 56, 35), "Lasagna": (24, 34, 19),
    "Meatloaf": (17, 9, 16), "Chili with beans": (17, 24, 10), "Chicken noodle soup": (6, 9, 3), "Tomato soup": (3, 21, 2.5), "Mac and cheese": (14, 41, 14), "Potato salad": (3, 14, 12),
    "Baked beans": (6, 27, 1), "Instant ramen": (9, 52, 15), "Corn dog": (7, 24, 12),
    # Restaurant and takeout
    "Hamburger": (13, 31, 9), "Cheeseburger": (15, 32, 13), "Double cheeseburger": (25, 34, 24), "French fries, medium": (4, 44, 16), "French fries, small": (3, 30, 11),
    "Fried chicken sandwich": (28, 42, 19), "Grilled chicken sandwich": (37, 44, 7), "Chicken tenders": (29, 21, 18), "Fried chicken drumstick": (15, 6, 13),
    "Fried chicken breast": (39, 13, 21), "Buffalo wings": (39, 5, 34), "Cheese pizza": (12, 36, 10), "Pepperoni pizza": (13, 35, 13), "Chicken burrito": (52, 110, 38),
    "Crunchy beef taco": (8, 13, 10), "Soft chicken taco": (13, 19, 8), "Chicken quesadilla": (29, 39, 29), "Turkey sub": (18, 46, 4), "Gyro": (28, 50, 32),
    "Chicken Caesar salad": (40, 18, 35), "Orange chicken": (23, 46, 19), "Fried rice": (8, 44, 10), "Lo mein": (11, 42, 11), "Pad thai": (13, 42, 12), "California roll": (9, 38, 7),
    "Spicy tuna roll": (24, 26, 10), "Breakfast sandwich": (19, 32, 27),
}
