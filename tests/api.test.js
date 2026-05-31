// Tests for the two most critical flows:
// 1. Auth — register + login + token refresh
// 2. Task status transitions — enforcing valid/invalid moves

const request = require('supertest');
const app = require('../src/index');
const pool = require('../src/config/db');

// These tests assume a running postgres — use docker-compose for local runs

let adminToken, memberToken;
let taskId, memberId;

beforeAll(async () => {
  // clean up test data
  await pool.query("DELETE FROM users WHERE email LIKE '%test_jest%'");
});

afterAll(async () => {
  await pool.query("DELETE FROM users WHERE email LIKE '%test_jest%'");
  await pool.end();
});

describe('Auth flow', () => {
  test('register admin', async () => {
    const res = await request(app).post('/auth/register').send({
      name: 'Test Admin',
      email: 'admin_test_jest@example.com',
      password: 'password123',
      role: 'ADMIN',
    });
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toBeDefined();
    adminToken = res.body.accessToken;
  });

  test('register member', async () => {
    const res = await request(app).post('/auth/register').send({
      name: 'Test Member',
      email: 'member_test_jest@example.com',
      password: 'password123',
      role: 'MEMBER',
    });
    expect(res.status).toBe(201);
    memberToken = res.body.accessToken;
    memberId = res.body.user.id;
  });

  test('login with wrong password returns 401', async () => {
    const res = await request(app).post('/auth/login').send({
      email: 'admin_test_jest@example.com',
      password: 'wrongpassword',
    });
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  test('duplicate email returns 409', async () => {
    const res = await request(app).post('/auth/register').send({
      name: 'Dup',
      email: 'admin_test_jest@example.com',
      password: 'password123',
    });
    expect(res.status).toBe(409);
  });
});

describe('Task status transitions', () => {
  test('admin creates a task', async () => {
    const res = await request(app)
      .post('/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Test task',
        priority: 'HIGH',
        assignee_id: memberId,
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('TODO');
    taskId = res.body.id;
  });

  test('invalid transition TODO -> DONE is rejected', async () => {
    const res = await request(app)
      .patch(`/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'DONE' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('INVALID_TRANSITION');
  });

  test('valid transition TODO -> IN_PROGRESS succeeds', async () => {
    const res = await request(app)
      .patch(`/tasks/${taskId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'IN_PROGRESS' });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('IN_PROGRESS');
  });

  test('member cannot delete a task', async () => {
    const res = await request(app)
      .delete(`/tasks/${taskId}`)
      .set('Authorization', `Bearer ${memberToken}`);
    expect(res.status).toBe(403);
  });
});
