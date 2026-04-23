const mongoose = require("mongoose");
const Schema = mongoose.Schema;

let passportLocalMongoose = require('passport-local-mongoose');
if (passportLocalMongoose.default) {
    passportLocalMongoose = passportLocalMongoose.default;
}

const farmerDb = new Schema({
    userAccount: [{ type: Schema.Types.ObjectId, ref: "User" }],
    feedback: [{ type: Schema.Types.ObjectId, ref: "Feedback" }],
    Admin: {
        name: { type: String, required: true },
        email: { type: String, required: true, unique: true },
        phoneNumber: { type: String, required: true },
        role: { type: String, default: "admin" }
    }
});

// Virtual to access role at root level
farmerDb.virtual('role').get(function() {
    return this.Admin?.role || "admin";
});

farmerDb.plugin(passportLocalMongoose, { 
    usernameField: 'Admin.email'
});

module.exports = mongoose.model("Db", farmerDb);