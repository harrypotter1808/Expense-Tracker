const mongoose = require('mongoose');

const ExpenseSchema = new mongoose.Schema({
    title: {
        type: String,
        required: [true, 'Please add a title'],
        trim: true
    },
    amount: {
        type: Number,
        required: [true, 'Please add a positive or negative number']
    },
    category: {
        type: String,
        required: [true, 'Please select a category'],
        trim: true
    },
    date: {
        type: Date,
        default: Date.now
    },
    trackerType: {
        type: String,
        enum: ['Personal', 'Savings'],
        default: 'Personal'
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        ref: 'User'
    }
});

module.exports = mongoose.model('Expense', ExpenseSchema);
