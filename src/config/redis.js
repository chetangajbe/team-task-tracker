const Redis = require('ioredis');

const redis = new Redis({
  host: process.env.REDIS_HOST || 'localhost',
  port: process.env.REDIS_PORT || 6379,
  // retry a few times before giving up — don't crash the whole app if Redis is down
  retryStrategy(times) {
    if (times > 3) return null;
    return Math.min(times * 200, 1000);
  },
});

redis.on('error', (err) => {
  // log but don't crash — app still works without cache
  console.error('Redis error:', err.message);
});

module.exports = redis;
