const exp = require("express");
require("dotenv").config();
const app = exp();
const port = process.env.PORT || 3000;
const path = require("path");
const crypto = require('crypto');
const session = require("express-session");
const MongoStore = require('connect-mongo').default;
const mongoose = require("mongoose");
const fs = require('fs');
const papa = require("papaparse");
const methodOverride = require('method-override');
const passport = require("passport");
const LocalStrategy = require('passport-local').Strategy;
const flash = require("connect-flash");
const multer = require('multer');


// Models
const db = require("./model/db");
const User = require("./model/user");
const FeedbackModel = require("./model/feedback");
const CropPricesModel = require("./model/CropPrices");

// Init Data

const cultcrop = require("./init/cultiCrops");

const WeatherAPIKey = process.env.API_KEY;
const DBURL=process.env.DB_URL;
// Database Connection
async function main() {
    await mongoose.connect(DBURL);
}
main().then(async () => {
    console.log("Connected to MongoDB");
    //await seedNestedAdmin(); // also call this here
    app.listen(port, () => console.log("Welcome to farm :)"));
}).catch((err) => {
    console.log("DB Connection Error:", err);
});

// Settings & Global Middleware
app.set("views", path.join(__dirname, "views"));
app.set("view engine", 'ejs');
app.use(methodOverride('_method'));
app.use(exp.urlencoded({ extended: true }));
app.use(exp.static(path.join(__dirname, "public")));
app.use(flash());
app.use(exp.json({ limit: '50mb' }));
app.use(exp.urlencoded({ limit: '50mb', extended: true }));




//mongo store
const store = MongoStore.create({
  mongoUrl: DBURL,
  crypto: {
    secret: 'majhasecretString',
  },
  touchAfter:24*300,
});

store.on("error",()=>{
console.log("Error in mongo desseion store",err);
});

// --- 1. SESSION CONFIG ---
const sessionOptions = {
    store,
    secret: 'majhasecretString',
    resave: false,
    saveUninitialized: false,
    cookie: {
        expires: Date.now() + 6 * 24 * 60 * 60 * 1000,
        maxAge: 6 * 24 * 60 * 60 * 1000,
        httpOnly: true,
    }
};



app.use(session(sessionOptions));

// --- 2. PASSPORT INITIALIZATION ---
app.use(passport.initialize());
app.use(passport.session());

// --- 3. PASSPORT STRATEGIES ---
passport.use('user-local', new LocalStrategy({ usernameField: 'email' }, User.authenticate()));

passport.use('admin-local', new LocalStrategy(
    { usernameField: 'email' },
    async (email, password, done) => {
        try {
            console.log("=== STRATEGY HIT ===");
            const admin = await db.findOne({ "Admin.email": email }).select('+salt +hash');

            if (!admin) {
                return done(null, false, { message: "No admin found" });
            }

            const hashToCompare = crypto.pbkdf2Sync(
                password, 
                admin.salt, 
                25000,
                512,
                'sha256'
            ).toString('hex');

            console.log("hash matches:", hashToCompare === admin.hash);

            if (hashToCompare !== admin.hash) {
                return done(null, false, { message: "Incorrect password" });
            }

            return done(null, admin);
        } catch (err) {
            console.log("STRATEGY ERROR:", err);
            return done(err);
        }
    }
));

passport.serializeUser((user, done) => {
    const activeRole = user.Admin?.role || user.role || "user";
    console.log("=== SERIALIZE ===");
    done(null, { id: user._id, role: activeRole });
});

passport.deserializeUser(async (obj, done) => {
    try {
        if (obj.role === "admin") {
            const admin = await db.findOne();
            done(null, admin);
        } else {
            const user = await User.findById(obj.id);
            done(null, user);
        }
    } catch (err) {
        done(err, null);
    }
});

// --- 4. LOCALS & PROTECTION MIDDLEWARE ---
app.use((req, res, next) => {
    res.locals.currUser = req.user;
    res.locals.success = req.flash("success");
    res.locals.error = req.flash("error");
    next();
});

const requireLogin = (req, res, next) => {
    if (!req.isAuthenticated()) return res.redirect('/login');
    next();
};

const requireAdmin = (req, res, next) => {
    if (!req.isAuthenticated() || req.user.Admin?.role !== 'admin') return res.redirect('/login');
    next();
};

const upload = multer({ storage: multer.memoryStorage() });

// --- 5. ROUTES ---

// Public Routes
app.get("/home", async (req, res) => {
    let id = req.user ? req.user._id : null;
    let commodities = await CropPricesModel.find();
    res.render("index.ejs", { id ,commodities:commodities});
});

app.get("/about", (req, res) => {
   let id = req.user ? req.user._id : null;
    res.render("about.ejs", { id });
});

app.get("/faq", (req, res) => res.render("faq.ejs"));

// Auth Routes
app.get("/login", (req, res) => res.render("login.ejs"));

app.post("/login", (req, res, next) => {
    const { role } = req.body;
    const strategy = (role === "admin") ? "admin-local" : "user-local";

    passport.authenticate(strategy, (err, user, info) => {
        if (err) return next(err);
        if (!user) {
            console.log("Auth Failed for role:", role, "Reason:", info.message);
            return res.redirect("/login");
        }
        req.logIn(user, (err) => {
            if (err) return next(err);
            const email = user.Admin?.email || user.email;
            console.log(`Login Success: ${email} as ${role}`);
            return (role === "admin") ? res.redirect("/admin/dashboard") : res.redirect(`/${user._id}/dashboard`);
        });
    })(req, res, next);
});

app.get("/logout", (req, res, next) => {
    req.logout((err) => {
        if (err) return next(err);
        req.session.destroy((err) => {
            if (err) return next(err);
            res.clearCookie('connect.sid');
            res.redirect("/home");
        });
    });
});

app.get("/register", async (req, res) => {
     console.log(cultcrop);
    res.render("register.ejs", { cultcrop });
});

app.post('/register', async (req, res) => {
    try {
        const { fullName, email, phone, location, cropType, password, confirmPassword } = req.body;
       
        if (password !== confirmPassword) return res.status(400).send("Passwords do not match.");

        const newUser = new User({
            fullname: fullName, email: email, phoneNumber: phone,
            farmLocation: location, currentCultivationCrop: cropType, role: "user"
        });

        const registeredUser = await User.register(newUser, password);
        let dbinfo = await db.findOne();
        if (dbinfo) {
            dbinfo.userAccount.push(registeredUser._id);
            await dbinfo.save();
        }
        res.redirect("/login");
    } catch (error) {
        console.error(error);
        res.status(500).send("Registration Error: " + error.message);
    }

});

// --- ADMIN ROUTES (ORDERED ABOVE USER ROUTES) ---
app.get("/admin/dashboard", requireAdmin, async (req, res) => {
    const dbInfo = await db.findOne().populate("feedback");
    let users = dbInfo.userAccount;
    let feedback = dbInfo.feedback;
    let totalratting = 0;
    feedback.forEach((x) => { totalratting += x.rating; });

    let totalUser = users.length;
    let totalFeedbacks = feedback.length;
    let avgRating = totalFeedbacks > 0 ? (totalratting / totalFeedbacks) : 0;
    res.render("admin/dashboard.ejs", { totalFeedbacks, totalUser, avgRating });
});

app.get("/admin/crops", requireAdmin, (req, res) => res.render("admin/crops.ejs"));

app.get("/admin/feedback", requireAdmin, async (req, res) => {
    try {
        let feedbacks = await FeedbackModel.find({});
        let totalFeedbacks = feedbacks.length;
        feedbacks.forEach(fb => { fb.formattedDate = extractDate(fb.date); });
        res.render("admin/feedback.ejs", { feedbacks, totalFeedbacks });
    } catch (err) { res.status(500).send("Error loading feedback"); }
});

app.delete("/admin/feedback", requireAdmin, async (req, res) => {
    try {
        let { id } = req.body;
        await FeedbackModel.findByIdAndDelete(id);
        await db.findOneAndUpdate({}, { $pull: { feedback: id } });
        res.redirect("/admin/feedback");
    } catch (err) { res.status(500).send("Error deleting feedback"); }
});

app.get("/admin/users", requireAdmin, async (req, res) => {
    const dbInfo = await db.findOne().populate("userAccount");
    let users = dbInfo.userAccount;
    res.render("admin/users.ejs", { users, totalUser: users.length });
});

app.delete("/admin/users", requireAdmin, async (req, res) => {
    try {
        let { id } = req.body;
        await User.findByIdAndDelete(id);
        await db.findOneAndUpdate({}, { $pull: { userAccount: id } });
        res.redirect("/admin/users");
    } catch (err) { res.status(500).send("Error deleting user"); }
});

app.get("/admin/markets", requireAdmin, (req, res) => res.render("admin/markets.ejs"));

app.post("/admin/markets", requireAdmin, upload.single('csvFile'), async (req, res) => {
    try {
        if (!req.file) return res.status(400).json({ error: "No file uploaded." });
        const csvText = req.file.buffer.toString('utf-8');
        const parsed = papa.parse(csvText, { header: true, skipEmptyLines: true, dynamicTyping: true });
        
        if (parsed.errors.length > 0) return res.status(400).json({ error: "CSV Error", details: parsed.errors });

        const rows = parsed.data.map(row => ({
            name: (row.name || row.Name || row.Crop || "").toString().trim(),
            price: (row.price || row.Price || "0").toString().trim(),
            change: (row.change || row.Change || "0").toString().trim(),
            trend: (row.trend || row.Trend || "up").toString().toLowerCase().trim()
        })).filter(row => row.name !== "");

        await CropPricesModel.deleteMany({});
        await CropPricesModel.insertMany(rows);

        res.status(200).json({ success: true, message: `Synced ${rows.length} commodities.` });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: "Database error: " + err.message });
    }
});

// --- USER ROUTES (ORDERED BELOW ADMIN ROUTES) ---
app.get("/:id/dashboard", requireLogin, async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).send("Invalid ID Format");

        const userInfo = await User.findById(id);
        if (!userInfo) return res.redirect("/login");

        const city = userInfo.farmLocation;
        const cropHarvested = userInfo.currentCultivationCrop || "wheat";

        const [cropData, sevendaysTemp, weatherResponse] = await Promise.all([
            parseCSV("Crop_recommendation"),
            getWeatherForecast(city),
            GetWeatherData(city)
        ]);

        const current = weatherResponse?.current || {};
        const weatherData = {
            SevendaysTemp: sevendaysTemp,
            icon: current.condition?.icon || "",
            temp: current.temp_c || 0,
            cond: current.condition?.text || "Unknown",
            humidity: current.humidity || 0,
            wind: current.wind_kph || 0,
            rain: current.precip_mm || 0,
        };
        let commodities = await CropPricesModel.find();
        const targetCrop = cropData.find(c => c.label?.toLowerCase().trim() === cropHarvested.toLowerCase().trim());
        const requirements = { ph: targetCrop?.ph || 6.5, N: targetCrop?.N || 120, P: targetCrop?.P || 60 };

        res.render("user/dashboard.ejs", { weatherData, commodities, ...requirements, cropHarvested, userInfo, id });
    } catch (error) {
        console.error(error);
        res.status(500).send("Dashboard Error");
    }
});

app.get("/:id/markets", requireLogin, async (req, res) => {
    let { id } = req.params;
    let user = await User.findById(id);
    let date = new Date().toLocaleString();
    let commodities = await CropPricesModel.find();
    res.render("user/markets.ejs", { commodities, date, id, user });
});

app.get("/:id/crops", requireLogin, async (req, res) => {
    try {
        let { id } = req.params;
        let user = await User.findById(id);
        let cropData = await parseCSV("Crop_recommendation");
        let suggestedCrops = SugesstedCropby(86, 18, cropData);
        res.render("user/crops.ejs", { suggestedCrops, id, user });
    } catch (err) { res.status(500).send("Crops logic error"); }
});

app.get("/:id/weather", requireLogin, async (req, res) => {
    try {
        const { id } = req.params;
        let user = await User.findById(id);
        const city = user.farmLocation || "Pune";
        let SevendaysTemp = await getWeatherForecast(city);
        let weatherResponse = await GetWeatherData(city);
        const current = weatherResponse.current;
        const weatherData = { SevendaysTemp, icon: current.condition.icon, temp: current.temp_c, cond: current.condition.text, feelsLike: current.feelslike_c, humidity: current.humidity, wind: current.wind_kph, pressure: current.pressure_mb };
        res.render("user/weather.ejs", { ...weatherData, id, user });
    } catch (err) { res.status(500).send("Weather logic error"); }
});

app.get("/:id/feedback", requireLogin, async (req, res) => {
    let { id } = req.params;
    let userInfo=await User.findById(id);
    res.render("user/feedback.ejs", { id,userInfo });
});

app.post("/:id/feedback", requireLogin, async (req, res) => {
    try {
        let { id } = req.params;
        const { service, feedback, rating } = req.body;
        let user = await User.findById(id);
        let dbInfo = await db.findOne();
        if (user) {
            let newFB = new FeedbackModel({ userName: user.fullname, email: user.email, msg: feedback, rating: Number(rating), service: service });
            let savedFB = await newFB.save();
            dbInfo.feedback.push(savedFB.id);
            await dbInfo.save();
        }
        res.redirect(`/${id}/feedback`);
    } catch (err) { res.status(500).send("Feedback post error"); }
});

// --- HELPER FUNCTIONS ---

let SugesstedCropby = (humidity, temp, Data) => {
    let uniqueCropNames = new Set();
    Data.forEach((crop) => {
        const cropTemp = Number(crop.temperature);
        const cropHumid = Number(crop.humidity);
        if (cropTemp >= (temp - 5) && cropTemp <= (temp + 5) && cropHumid >= (humidity - 5) && cropHumid <= (humidity + 5)) {
            uniqueCropNames.add(crop.label);
        }
    });
    return Array.from(uniqueCropNames);
};

let GetWeatherData = async (cityName) => {
    let res = await fetch(`https://api.weatherapi.com/v1/current.json?key=${WeatherAPIKey}&q=${cityName}`);
    return await res.json();
}

let parseCSV = (fileName) => {
    return new Promise((resolve, reject) => {
        const csvFilePath = path.join(__dirname, `${fileName}.csv`);

        // Check file exists first
        if (!fs.existsSync(csvFilePath)) {
            console.error(`CSV not found: ${csvFilePath}`);
            return resolve([]); // return empty array instead of crashing
        }

        let Data = [];
        const fileStream = fs.createReadStream(csvFilePath);
        const papaStream = papa.parse(papa.NODE_STREAM_INPUT, { header: true, dynamicTyping: true });
        fileStream.pipe(papaStream);
        papaStream.on('data', (row) => Data.push(row));
        papaStream.on('finish', () => resolve(Data));
        papaStream.on('error', (err) => reject(err));
        fileStream.on('error', (err) => reject(err)); // ← this line was also missing
    });
};

async function getWeatherForecast(city) {
    const url = `https://api.weatherapi.com/v1/forecast.json?key=${WeatherAPIKey}&q=${city}&days=7&aqi=no&alerts=no`;
    try {
        const response = await fetch(url);
        const data = await response.json();
        return data.forecast.forecastday.map(item => ({
            day: new Date(item.date).toLocaleDateString('en-US', { weekday: 'short' }),
            temp: Math.round(item.day.avgtemp_c),
            condition: item.day.condition.text.toLowerCase()
        }));
    } catch (error) { return []; }
}

function extractDate(timestamp) {
    const dateObj = new Date(timestamp);
    return `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
}

const seedNestedAdmin = async () => {
    try {
        const adminExists = await db.findOne({ "Admin.email": "desai@123" });
        if (!adminExists) {
            const newAdminDoc = new db({
                Admin: { name: "desai", email: "desai@123", phoneNumber: "1234567890", role: "admin" },
                userAccount: [],
                feedback: []
            });
            await db.register(newAdminDoc, "1234");
            console.log("✅ Admin Created!");
        }
    } catch (err) { console.error(err); }
};



/*pass:Dt6QVzTFxis2yDoW
username: farmerWB-site
mongodb+srv://farmerWB-site:Dt6QVzTFxis2yDoW@cluster0.bx0sxz9.mongodb.net/?appName=Cluster0*/