const mongoose=require("mongoose");
let passportLocalMongoose = require('passport-local-mongoose');
if (passportLocalMongoose.default) {
    passportLocalMongoose = passportLocalMongoose.default;
}
const Schema=mongoose.Schema;

userSchema=new Schema({
  fullname:{
    type:String,
    required:true
  },
  email:{
      type:String,
      required:true,
      unique:true,
      lowercase:true,
      trim:true
  },
  phoneNumber: {
        type: String,
        required:true,
        trim: true
        },
    farmLocation: {
        type: String,
        required:true,
        trim: true
    },    
    currentCultivationCrop: {
        type: String,
        default: 'rice',
        trim: true
    },
   /* password: {
        type: String,
        required: true,
        //minlength: 8 // Good practice for security
    },*/
    role:{
         type:String,
          default:"user"
      }
  ,
     date: {
      type: Date,
      default: Date.now // Note: No parentheses here!
   }
});
if (passportLocalMongoose.default) passportLocalMongoose = passportLocalMongoose.default;
userSchema.plugin(passportLocalMongoose, { usernameField: 'email' });

const User=mongoose.model("User",userSchema);
module.exports=User;