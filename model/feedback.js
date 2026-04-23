const mongoose=require("mongoose");
const Schema=mongoose.Schema;

userFeedbackSchema=new Schema({
     userName:{
        type:String,
        required:true,
     },
     email:{
          type:String,
          required:true,
     },
     msg:{
        type:String,
        required:true,
     },
     rating:{
        type:Number,
        default:2,
        min:1,
        max:5
     },
     date: {
      type: Date,
      default: Date.now // Note: No parentheses here!
   },
   service:{
        type:String,
        required:true,
     },

});

Feedback=mongoose.model("Feedback",userFeedbackSchema);
module.exports=Feedback;