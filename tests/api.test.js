const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const app = require('../server');
const User = require('../models/User');
const Expense = require('../models/Expense');

let mongoServer;
let token;

beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    const uri = mongoServer.getUri();
    await mongoose.connect(uri);
});

afterAll(async () => {
    await mongoose.disconnect();
    await mongoServer.stop();
});

beforeEach(async () => {
    await User.deleteMany({});
    await Expense.deleteMany({});
});

describe('Auth API', () => {
    it('should register a new user', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({
                username: 'testuser',
                password: 'password123'
            });
        expect(res.statusCode).toEqual(201);
        expect(res.body).toHaveProperty('token');
    });

    it('should login an existing user', async () => {
        await request(app).post('/api/auth/register').send({
            username: 'testuser',
            password: 'password123'
        });

        const res = await request(app)
            .post('/api/auth/login')
            .send({
                username: 'testuser',
                password: 'password123'
            });
        expect(res.statusCode).toEqual(200);
        expect(res.body).toHaveProperty('token');
        token = res.body.token; // Save token for expense tests
    });
});

describe('Expenses API', () => {
    beforeEach(async () => {
        // Create user and get token
        const res = await request(app).post('/api/auth/register').send({
            username: 'expenseuser',
            password: 'password123'
        });
        token = res.body.token;
    });

    it('should create a new expense', async () => {
        const res = await request(app)
            .post('/api/expenses')
            .set('Authorization', `Bearer ${token}`)
            .send({
                title: 'Groceries',
                amount: -50,
                category: 'Food',
                trackerType: 'Personal'
            });
        expect(res.statusCode).toEqual(201);
        expect(res.body.data.title).toEqual('Groceries');
    });

    it('should fetch paginated expenses', async () => {
        const user = await User.findOne({ username: 'expenseuser' });
        await Expense.insertMany([
            { title: 'Item 1', amount: -10, category: 'Food', trackerType: 'Personal', userId: user._id },
            { title: 'Item 2', amount: -20, category: 'Food', trackerType: 'Personal', userId: user._id }
        ]);

        const res = await request(app)
            .get('/api/expenses?page=1&limit=1')
            .set('Authorization', `Bearer ${token}`);
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.data.length).toEqual(1);
        expect(res.body.pagination.total).toEqual(2);
    });

    it('should aggregate stats properly', async () => {
        const user = await User.findOne({ username: 'expenseuser' });
        await Expense.insertMany([
            { title: 'Salary', amount: 5000, category: 'Income', trackerType: 'Personal', userId: user._id },
            { title: 'Rent', amount: -1500, category: 'Rent', trackerType: 'Personal', userId: user._id }
        ]);

        const res = await request(app)
            .get('/api/expenses/stats?trackerType=Personal')
            .set('Authorization', `Bearer ${token}`);
        
        expect(res.statusCode).toEqual(200);
        expect(res.body.data.balances.totalIncome).toEqual(5000);
        expect(res.body.data.balances.totalExpense).toEqual(-1500);
    });
});
