const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Expense = require('../models/Expense');
const { protect } = require('../middleware/auth');
const multer = require('multer');
const csv = require('csv-parser');
const stream = require('stream');

const upload = multer({ storage: multer.memoryStorage() });

// @route   GET /api/expenses/stats
// @desc    Get aggregated stats for logged in user (totals, categories, trends)
router.get('/stats', protect, async (req, res) => {
    try {
        const { trackerType, filter } = req.query;
        
        // Build base match
        const matchStage = { userId: new mongoose.Types.ObjectId(req.user.id) };
        if (trackerType && trackerType !== 'all') {
            matchStage.trackerType = trackerType;
        }

        // Apply Date Filter
        if (filter === 'month') {
            const now = new Date();
            matchStage.date = { $gte: new Date(now.getFullYear(), now.getMonth(), 1) };
        } else if (filter === 'week') {
            const now = new Date();
            const startOfWeek = new Date(now);
            startOfWeek.setDate(now.getDate() - 7);
            matchStage.date = { $gte: startOfWeek };
        }

        // Aggregate overall balances
        const balances = await Expense.aggregate([
            { $match: matchStage },
            { 
                $group: { 
                    _id: null, 
                    totalAmount: { $sum: "$amount" },
                    totalIncome: { $sum: { $cond: [{ $gt: ["$amount", 0] }, "$amount", 0] } },
                    totalExpense: { $sum: { $cond: [{ $lt: ["$amount", 0] }, "$amount", 0] } }
                }
            }
        ]);

        // Aggregate by Category (expenses only)
        const categories = await Expense.aggregate([
            { $match: { ...matchStage, amount: { $lt: 0 } } },
            { 
                $group: { 
                    _id: "$category", 
                    total: { $sum: { $abs: "$amount" } } 
                } 
            },
            { $sort: { total: -1 } }
        ]);

        // Aggregate daily trends (expenses only)
        const trends = await Expense.aggregate([
            { $match: { ...matchStage, amount: { $lt: 0 } } },
            {
                $group: {
                    _id: { $dateToString: { format: "%Y-%m-%d", date: "$date" } },
                    total: { $sum: { $abs: "$amount" } }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        // Always fetch current month expenses to power the Budget Progress bar
        const nowForBudget = new Date();
        const startOfCurrentMonth = new Date(nowForBudget.getFullYear(), nowForBudget.getMonth(), 1);
        const currentMonthMatchStage = { 
            userId: new mongoose.Types.ObjectId(req.user.id), 
            date: { $gte: startOfCurrentMonth },
            amount: { $lt: 0 } 
        };
        if (trackerType && trackerType !== 'all') {
            currentMonthMatchStage.trackerType = trackerType;
        }

        const currentMonthExpenseAgg = await Expense.aggregate([
            { $match: currentMonthMatchStage },
            { $group: { _id: null, total: { $sum: { $abs: "$amount" } } } }
        ]);
        const currentMonthExpenseTotal = currentMonthExpenseAgg[0] ? currentMonthExpenseAgg[0].total : 0;

        res.status(200).json({
            success: true,
            data: {
                balances: balances[0] || { totalAmount: 0, totalIncome: 0, totalExpense: 0 },
                categories,
                trends,
                currentMonthExpense: currentMonthExpenseTotal
            }
        });

    } catch (err) {
        console.error(err);
        res.status(500).json({ success: false, error: 'Server Error' });
    }
});

// @route   GET /api/expenses
// @desc    Get paginated expenses
router.get('/', protect, async (req, res) => {
    try {
        const page = parseInt(req.query.page, 10) || 1;
        const limit = parseInt(req.query.limit, 10) || 10;
        const startIndex = (page - 1) * limit;

        const { trackerType, filter } = req.query;
        
        let query = { userId: req.user.id };
        if (trackerType && trackerType !== 'all') {
            query.trackerType = trackerType;
        }

        if (filter === 'month') {
            const now = new Date();
            query.date = { $gte: new Date(now.getFullYear(), now.getMonth(), 1) };
        } else if (filter === 'week') {
            const now = new Date();
            const startOfWeek = new Date(now);
            startOfWeek.setDate(now.getDate() - 7);
            query.date = { $gte: startOfWeek };
        }

        const total = await Expense.countDocuments(query);
        const expenses = await Expense.find(query)
                                      .sort({ date: -1 })
                                      .skip(startIndex)
                                      .limit(limit);

        res.status(200).json({
            success: true,
            count: expenses.length,
            pagination: {
                total,
                page,
                pages: Math.ceil(total / limit)
            },
            data: expenses
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: 'Server Error'
        });
    }
});

// @route   POST /api/expenses
// @desc    Add an expense
router.post('/', protect, async (req, res) => {
    try {
        const { title, amount, category, trackerType } = req.body;

        const expense = await Expense.create({
            title,
            amount: Number(amount),
            category,
            trackerType: trackerType || 'Personal',
            userId: req.user.id
        });

        res.status(201).json({
            success: true,
            data: expense
        });
    } catch (err) {
        if (err.name === 'ValidationError') {
            const messages = Object.values(err.errors).map(val => val.message);
            res.status(400).json({
                success: false,
                error: messages
            });
        } else {
            res.status(500).json({
                success: false,
                error: 'Server Error'
            });
        }
    }
});

// @route   DELETE /api/expenses/:id
// @desc    Delete an expense
router.delete('/:id', protect, async (req, res) => {
    try {
        const expense = await Expense.findById(req.params.id);

        if (!expense) {
            return res.status(404).json({
                success: false,
                error: 'No expense found'
            });
        }

        // Make sure user owns expense
        if (expense.userId.toString() !== req.user.id) {
            return res.status(401).json({ success: false, error: 'Not authorized' });
        }

        await expense.deleteOne();

        res.status(200).json({
            success: true,
            data: {}
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: 'Server Error'
        });
    }
});

// @route   POST /api/expenses/upload
// @desc    Upload CSV to bulk insert expenses
router.post('/upload', protect, upload.single('file'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ success: false, error: 'Please upload a CSV file' });
    }

    const results = [];
    const bufferStream = new stream.PassThrough();
    bufferStream.end(req.file.buffer);

    bufferStream
        .pipe(csv())
        .on('data', (data) => {
            // Mapping CSV: "Date","Title","Tracker","Category","Amount"
            const title = data.Title || data.title;
            const amountParam = data.Amount || data.amount;
            const parsedAmount = Number(amountParam);

            if (title && !isNaN(parsedAmount)) {
                results.push({
                    title: title.trim(),
                    amount: parsedAmount,
                    category: (data.Category || data.category || 'Other').trim(),
                    trackerType: (data.Tracker || data.trackerType || data.tracker || 'Personal').trim(),
                    date: new Date(data.Date || data.date || Date.now()),
                    userId: req.user.id
                });
            }
        })
        .on('end', async () => {
            try {
                if (results.length > 0) {
                    await Expense.insertMany(results);
                }
                res.status(200).json({
                    success: true,
                    count: results.length,
                    message: `Successfully imported ${results.length} transactions`
                });
            } catch (err) {
                console.error(err);
                res.status(500).json({ success: false, error: 'Database import failed' });
            }
        })
        .on('error', (error) => {
            console.error(error);
            res.status(500).json({ success: false, error: 'Failed to process CSV' });
        });
});

module.exports = router;
