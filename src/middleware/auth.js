export function requireAuth(req, res, next) {
  if (!req.session?.user) {
    return res.status(401).json({ error: 'Login required' });
  }

  return next();
}

export function currentUser(req, res) {
  res.json({
    user: req.session?.user || null,
  });
}
