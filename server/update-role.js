require("dotenv").config();
const mongoose = require("mongoose");
const User = require("./models/User");

const MONGO_URI = process.env.MONGO_URI;

mongoose
    .connect(MONGO_URI)
    .then(async () => {
        console.log("Connected to MongoDB");
        const email = "admin@gmail.com";
        const user = await User.findOne({ userEmail: email });

        if (user) {
            user.role = "instructor";
            await user.save();
            console.log(`Successfully updated role for ${email} to instructor.`);
        } else {
            console.log(`User with email ${email} not found.`);
        }
        process.exit();
    })
    .catch((e) => {
        console.error("Error:", e);
        process.exit(1);
    });
