const express = require('express');
const cors = require('cors');
const { MongoClient } = require('mongodb');
const { getMongoConfig } = require('./mongodb-config');

const { uri, dbName } = getMongoConfig();

const app = express();
app.use(cors({
  origin: [
    /https:\/\/.*\.netlify\.app$/,
    /https:\/\/.*\.vercel\.app$/,
    /https:\/\/.*\.github\.io$/,
    /http:\/\/localhost:\d+/, 
    /http:\/\/127\.0\.0\.1:\d+/
  ],
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  credentials: true
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

let client;
let db;

async function connectToMongo(databaseName = dbName) {
  if (!client) {
    client = new MongoClient(uri, {
      serverSelectionTimeoutMS: 10000,
      maxPoolSize: 1
    });
  }

  try {
    if (!client.topology?.isConnected?.()) {
      await client.connect();
    }

    db = client.db(databaseName);
    console.log(`[MongoAPI] Connected to MongoDB database: ${databaseName}`);
    return db;
  } catch (error) {
    console.error('[MongoAPI] Connection failed:', error);
    throw error;
  }
}

async function readCollection(database, collectionName, sort = null) {
  try {
    const cursor = database.collection(collectionName).find({});
    if (sort) {
      cursor.sort(sort);
    }
    return await cursor.toArray();
  } catch (error) {
    if (error.codeName === 'NamespaceNotFound') {
      return [];
    }
    throw error;
  }
}

function normalizeStudentMatchValue(value) {
  return String(value ?? '').trim();
}

function getStudentMatchFields(student) {
  const candidateFields = [
    student?.nis,
    student?.NIS,
    student?.nis_siswa,
    student?.student_id,
    student?.id,
    student?.uid,
    student?.uid_siswa,
    student?.NISN,
    student?.['NIS'],
    student?.['nis']
  ];

  const studentNis = normalizeStudentMatchValue(candidateFields.find(Boolean));
  const studentNisNoZero = studentNis.replace(/^0+/, '');

  const studentKode = normalizeStudentMatchValue(
    student?.kode || student?.KODE || student?.kode_unik || student?.unique_code || student?.login_code || student?.['KODE']
  );
  const studentPassword = normalizeStudentMatchValue(
    student?.password || student?.passwd || student?.pass || student?.kode || student?.KODE || student?.kode_unik || student?.unique_code || student?.login_code || student?.['KODE']
  );
  const studentName = normalizeStudentMatchValue(
    student?.name || student?.nama || student?.Nama || student?.nama_siswa || student?.['Nama Siswa'] || student?.['Nama']
  );

  return { studentNis, studentNisNoZero, studentKode, studentPassword, studentName };
}

function studentMatchesCredential(student, identifier, password) {
  const normalizedIdentifier = normalizeStudentMatchValue(identifier);
  const normalizedIdentifierNoZero = normalizedIdentifier.replace(/^0+/, '');
  const normalizedPassword = normalizeStudentMatchValue(password);
  const normalizedPasswordLower = normalizedPassword.toLowerCase();
  const { studentNis, studentNisNoZero, studentKode, studentPassword, studentName } = getStudentMatchFields(student);

  const idMatches = (studentNis && (studentNis === normalizedIdentifier || studentNisNoZero === normalizedIdentifierNoZero))
    || (studentKode && studentKode === normalizedIdentifier)
    || (studentName && studentName.toLowerCase() === normalizedIdentifier.toLowerCase());

  if (!idMatches) {
    return false;
  }

  const passMatchesStored = Boolean(studentPassword && ((studentPassword === normalizedPassword) || (studentPassword.toLowerCase() === normalizedPasswordLower)));
  const passMatchesNis = Boolean(studentNis && (normalizedPassword === studentNis || normalizedPassword === studentNisNoZero));
  const passMatchesKode = Boolean(studentKode && normalizedPassword === studentKode);

  return passMatchesStored || passMatchesNis || passMatchesKode;
}

function normalizeGuardianMatchValue(value) {
  return String(value ?? '').trim();
}

function getGuardianMatchFields(item) {
  return {
    code: normalizeGuardianMatchValue(item?.kode_wali || item?.kode_guru || item?.kode || item?.KODE || item?.kode_unik || item?.unique_code || item?.login_code || item?.nip || item?.nip_guru || item?.nip_wali || item?.nip_wali_kelas || item?.user_id || item?.userId || item?.username || item?.user || item?.id),
    password: normalizeGuardianMatchValue(item?.password || item?.passwd || item?.pass || item?.kode_wali || item?.kode_guru || item?.kode || item?.KODE || item?.kode_unik || item?.unique_code || item?.login_code || item?.nip || item?.nip_guru || item?.nip_wali || item?.nip_wali_kelas || item?.username || item?.user || item?.id),
    username: normalizeGuardianMatchValue(item?.username || item?.user || item?.userId || item?.user_id || item?.guru_wali || item?.guruWali || item?.wali_kelas || item?.waliKelas || item?.nama || item?.name),
    name: normalizeGuardianMatchValue(item?.nama || item?.name || item?.guru_wali || item?.guruWali || item?.wali_kelas || item?.waliKelas || item?.nama_wali || item?.nama_guru_wali || item?.username),
    role: String(item?.role || '').trim(),
    klass: normalizeGuardianMatchValue(item?.kelas_wali || item?.kelas || item?.class || item?.grade)
  };
}

function guardianMatchesCredential(item, identifier, password, collectionRole = '') {
  const normalizedIdentifier = normalizeGuardianMatchValue(identifier).toLowerCase();
  const normalizedPassword = normalizeGuardianMatchValue(password);
  const fields = getGuardianMatchFields(item);
  const identifierCandidates = [fields.code, fields.username, fields.name].filter(Boolean).map(v => v.toLowerCase());
  const matchesIdentifier = identifierCandidates.some(val => val === normalizedIdentifier);

  const roleLower = String(fields.role || collectionRole || '').toLowerCase();
  const genericGuruWali = ['guru wali', 'guruwali', 'guru-wali'].includes(normalizedIdentifier);
  const genericWaliKelas = ['wali kelas', 'walikelas', 'wali', 'admin kelas', 'wali_kelas'].includes(normalizedIdentifier);
  const matchesGeneric = (genericGuruWali && roleLower.includes('guru wali'))
    || (genericWaliKelas && (roleLower.includes('wali kelas') || roleLower.includes('admin kelas') || roleLower.includes('walikelas') || roleLower.includes('wali')));

  if (!matchesIdentifier && !matchesGeneric) {
    return false;
  }

  const passwordCandidates = [fields.password, fields.code, fields.username].filter(Boolean);
  return passwordCandidates.some(val => val === normalizedPassword);
}

function inferGuardianRole(item, collectionRole) {
  const rawRole = String(item?.role || collectionRole || '').trim().toLowerCase();
  if (rawRole.includes('guru wali') || rawRole.includes('guruwali') || rawRole.includes('guru-wali') || rawRole.includes('guru_wali')) {
    return 'Guru Wali';
  }
  if (rawRole.includes('wali kelas') || rawRole.includes('walikelas') || rawRole.includes('admin kelas') || rawRole.includes('wali_kelas') || rawRole.includes('wali')) {
    return 'Wali Kelas';
  }
  return collectionRole || 'Wali Kelas';
}

app.get('/api/data/guardians/search', async (req, res) => {
  try {
    const identifier = req.query.identifier || '';
    const password = req.query.password || '';

    if (!identifier || !password) {
      return res.json({ found: null });
    }

    const database = await connectToMongo('Guru');
    const [waliKelas, guruWali] = await Promise.all([
      readCollection(database, 'Wali Kelas'),
      readCollection(database, 'Guru Wali')
    ]);

    const allGuardians = [
      ...waliKelas.map(item => ({ ...item, _collection: 'Wali Kelas' })),
      ...guruWali.map(item => ({ ...item, _collection: 'Guru Wali' }))
    ];

    const foundGuardian = allGuardians.find(item => guardianMatchesCredential(item, identifier, password, item._collection));

    if (!foundGuardian) {
      return res.json({ found: null });
    }

    const result = {
      ...foundGuardian,
      role: inferGuardianRole(foundGuardian, foundGuardian._collection),
      class: String(foundGuardian.kelas || foundGuardian.class || foundGuardian.kelas_wali || foundGuardian.kelas_wali_kelas || foundGuardian.grade || '').trim()
    };

    return res.json({ found: result });
  } catch (error) {
    console.error('Failed to search guardians:', error);
    res.status(500).json({ error: 'Failed to search guardians', details: error.message });
  }
});

app.get('/health', async (req, res) => {
  try {
    const database = await connectToMongo('admin');
    const result = await database.command({ ping: 1 });
    res.json({ ok: true, ping: result });
  } catch (error) {
    console.error('Mongo health check failed:', error);
    res.status(500).json({
      ok: false,
      error: error.message || 'Mongo connection failed',
      code: error.code || 'UNKNOWN',
      details: error.reason || null
    });
  }
});

app.get('/api/logs', async (req, res) => {
  try {
    const database = await connectToMongo('admin');
    const logs = await readCollection(database, 'logs', { createdAt: -1 });
    res.json(logs);
  } catch (error) {
    console.error('Failed to fetch logs:', error);
    res.status(500).json({ error: 'Failed to fetch logs' });
  }
});

app.get('/api/students', async (req, res) => {
  try {
    const database = await connectToMongo('Data_siswa');
    const students = await readCollection(database, 'X-A');
    res.json(students);
  } catch (error) {
    console.error('Failed to fetch students:', error);
    res.status(500).json({ error: 'Failed to fetch students' });
  }
});

// ==================== Students Endpoints ====================

// GET /api/data/students/search - Pencarian cepat siswa berdasarkan identifier + password
app.get('/api/data/students/search', async (req, res) => {
  try {
    const identifier = req.query.identifier || '';
    const password = req.query.password || '';

    if (!identifier || !password) {
      return res.json({ found: null, className: null });
    }

    const database = await connectToMongo('Data_siswa');
    const allClasses = [
      'X-A', 'X-B', 'X-C', 'X-D', 'X-E', 'X-F', 'X-G', 'X-H', 'X-I', 'X-J', 'X-K',
      'XI-A', 'XI-B', 'XI-C', 'XI-D', 'XI-E', 'XI-F', 'XI-G', 'XI-H', 'XI-I', 'XI-J', 'XI-K',
      'XII-A', 'XII-B', 'XII-C', 'XII-D', 'XII-E', 'XII-F', 'XII-G', 'XII-H', 'XII-I', 'XII-J', 'XII-K'
    ];

    for (const className of allClasses) {
      const classStudents = await readCollection(database, className);
      const foundStudent = classStudents.find(student => studentMatchesCredential(student, identifier, password));
      if (foundStudent) {
        if (!foundStudent.kelas && !foundStudent.class) {
          foundStudent.kelas = className;
        }
        console.log(`[MongoAPI] Fast student search matched ${identifier} in ${className}`);
        return res.json({ found: foundStudent, className });
      }
    }

    res.json({ found: null, className: null });
  } catch (error) {
    console.error('Failed to search students:', error);
    res.status(500).json({ error: 'Failed to search students', details: error.message });
  }
});

// GET /api/data/students/:class - Data siswa per kelas
app.get('/api/data/students/:className', async (req, res) => {
  try {
    const { className } = req.params;

    if (className === 'search') {
      const identifier = req.query.identifier || '';
      const password = req.query.password || '';

      if (!identifier || !password) {
        return res.json({ found: null, className: null });
      }

      const database = await connectToMongo('Data_siswa');
      const allClasses = [
        'X-A', 'X-B', 'X-C', 'X-D', 'X-E', 'X-F', 'X-G', 'X-H', 'X-I', 'X-J', 'X-K',
        'XI-A', 'XI-B', 'XI-C', 'XI-D', 'XI-E', 'XI-F', 'XI-G', 'XI-H', 'XI-I', 'XI-J', 'XI-K',
        'XII-A', 'XII-B', 'XII-C', 'XII-D', 'XII-E', 'XII-F', 'XII-G', 'XII-H', 'XII-I', 'XII-J', 'XII-K'
      ];

      for (const currentClass of allClasses) {
        const classStudents = await readCollection(database, currentClass);
        const foundStudent = classStudents.find(student => studentMatchesCredential(student, identifier, password));
        if (foundStudent) {
          if (!foundStudent.kelas && !foundStudent.class) {
            foundStudent.kelas = currentClass;
          }
          console.log(`[MongoAPI] Fast student search matched ${identifier} in ${currentClass}`);
          return res.json({ found: foundStudent, className: currentClass });
        }
      }

      return res.json({ found: null, className: null });
    }

    const database = await connectToMongo('Data_siswa');
    
    console.log(`[MongoAPI] Fetching students from collection: ${className}`);
    
    const students = await readCollection(database, className);
    res.json(students);
  } catch (error) {
    console.error('Failed to fetch students by class:', error);
    res.status(500).json({ error: 'Failed to fetch students by class', details: error.message });
  }
});

// GET /api/data/students - Data siswa dari SEMUA kelas (merged)
app.get('/api/data/students', async (req, res) => {
  try {
    const database = await connectToMongo('Data_siswa');
    
    const allClasses = [
      'X-A', 'X-B', 'X-C', 'X-D', 'X-E', 'X-F', 'X-G', 'X-H', 'X-I', 'X-J', 'X-K',
      'XI-A', 'XI-B', 'XI-C', 'XI-D', 'XI-E', 'XI-F', 'XI-G', 'XI-H', 'XI-I', 'XI-J', 'XI-K',
      'XII-A', 'XII-B', 'XII-C', 'XII-D', 'XII-E', 'XII-F', 'XII-G', 'XII-H', 'XII-I', 'XII-J', 'XII-K'
    ];
    
    let allStudents = [];
    
    for (const className of allClasses) {
      try {
        const classStudents = await readCollection(database, className);
        
        classStudents.forEach(student => {
          if (!student.kelas && !student.class) {
            student.kelas = className;
          }
        });
        
        allStudents = allStudents.concat(classStudents);
        console.log(`[MongoAPI] Loaded ${classStudents.length} students from ${className}`);
      } catch (classError) {
        console.warn(`[MongoAPI] Failed to fetch from ${className}:`, classError.message);
      }
    }
    
    console.log(`[MongoAPI] Total students loaded: ${allStudents.length}`);
    res.json(allStudents);
  } catch (error) {
    console.error('Failed to fetch all students:', error);
    res.status(500).json({ error: 'Failed to fetch all students', details: error.message });
  }
});


// ==================== Admin Endpoints ====================
// Wali Kelas data has been moved to database "Guru" and is now exposed via /api/data/wali-kelas.

// GET /api/data/admin/petugas - Admin petugas KAMTIB
app.get('/api/data/admin/petugas', async (req, res) => {
  try {
    const database = await connectToMongo('data_admin');
    const data = await readCollection(database, 'petugas');
    console.log(`[MongoAPI] Loaded ${data.length} petugas`);
    res.json(data);
  } catch (error) {
    console.error('Failed to fetch admin petugas:', error);
    res.status(500).json({ error: 'Failed to fetch admin petugas', details: error.message });
  }
});

// GET /api/data/admin/pembina - Admin pembina
app.get('/api/data/admin/pembina', async (req, res) => {
  try {
    const database = await connectToMongo('data_admin');
    const data = await readCollection(database, 'pembina');
    console.log(`[MongoAPI] Loaded ${data.length} pembina`);
    res.json(data);
  } catch (error) {
    console.error('Failed to fetch admin pembina:', error);
    res.status(500).json({ error: 'Failed to fetch admin pembina', details: error.message });
  }
});

// ==================== Violations Endpoint ====================

// GET /api/data/violations - Daftar pelanggaran dan poinnya
app.get('/api/data/violations', async (req, res) => {
  try {
    const database = await connectToMongo('Pelanggaran');
    const violations = await readCollection(database, 'Poin Pelanggaran');
    console.log(`[MongoAPI] Loaded ${violations.length} violations`);
    res.json(violations);
  } catch (error) {
    console.error('Failed to fetch Pelanggaran:', error);
    res.status(500).json({ error: 'Failed to fetch violations data', details: error.message });
  }
});

// ==================== Teachers Endpoint ====================

// GET /api/data/teachers - Data guru wali
app.get('/api/data/teachers', async (req, res) => {
  try {
    const database = await connectToMongo('Guru');
    const teachers = await readCollection(database, 'Guru Wali');
    console.log(`[MongoAPI] Loaded ${teachers.length} teachers`);
    res.json(teachers);
  } catch (error) {
    console.error('Failed to fetch Guru:', error);
    res.status(500).json({ error: 'Failed to fetch teachers data', details: error.message });
  }
});

// GET /api/data/guru-wali - Alias untuk data guru wali
app.get('/api/data/guru-wali', async (req, res) => {
  try {
    const database = await connectToMongo('Guru');
    const teachers = await readCollection(database, 'Guru Wali');
    console.log(`[MongoAPI] Loaded ${teachers.length} guru wali`);
    res.json(teachers);
  } catch (error) {
    console.error('Failed to fetch Guru Wali:', error);
    res.status(500).json({ error: 'Failed to fetch guru wali data', details: error.message });
  }
});

// GET /api/data/wali-kelas - Data wali kelas
app.get('/api/data/wali-kelas', async (req, res) => {
  try {
    const database = await connectToMongo('Guru');
    const waliKelas = await readCollection(database, 'Wali Kelas');
    console.log(`[MongoAPI] Loaded ${waliKelas.length} wali kelas`);
    res.json(waliKelas);
  } catch (error) {
    console.error('Failed to fetch Wali Kelas:', error);
    res.status(500).json({ error: 'Failed to fetch wali kelas data', details: error.message });
  }
});

// ==================== Barang Sitaan Endpoint ====================

// GET /api/data/barang-sitaan - Data barang sitaan
app.get('/api/data/barang-sitaan', async (req, res) => {
  try {
    const database = await connectToMongo('admin');
    const barang = await readCollection(database, 'barang_sitaan');
    console.log(`[MongoAPI] Loaded ${barang.length} barang sitaan`);
    res.json(barang);
  } catch (error) {
    console.error('Failed to fetch barang_sitaan:', error);
    res.status(500).json({ error: 'Failed to fetch barang sitaan data', details: error.message });
  }
});

// ==================== Logs Endpoints ====================

// GET /api/logs - Ambil semua logs
app.get('/api/logs', async (req, res) => {
  try {
    const database = await connectToMongo();
    const logs = await database.collection('logs').find({}).sort({ createdAt: -1 }).toArray();
    console.log(`[MongoAPI] Loaded ${logs.length} logs`);
    res.json(logs);
  } catch (error) {
    console.error('Failed to fetch logs:', error);
    res.status(500).json({ error: 'Failed to fetch logs' });
  }
});

// POST /api/logs - Insert log baru
app.post('/api/logs', async (req, res) => {
  try {
    const database = await connectToMongo('admin');
    const payload = {
      ...req.body,
      createdAt: new Date()
    };

    const result = await database.collection('logs').insertOne(payload);
    console.log(`[MongoAPI] Inserted log with id: ${result.insertedId}`);
    res.status(201).json({ id: result.insertedId, ...payload });
  } catch (error) {
    console.error('Failed to insert log:', error);
    res.status(500).json({ error: 'Failed to insert log' });
  }
});

// ==================== Update Endpoint ====================

// POST /api/data/update - Update data di collection/subcollection
app.post('/api/data/update', async (req, res) => {
  try {
    const { collection, query, update } = req.body;
    
    if (!collection || !query) {
      return res.status(400).json({ error: 'Missing collection or query parameters' });
    }
    
    const database = await connectToMongo('admin');
    const col = database.collection(collection);
    
    const result = await col.updateMany(query, { $set: update });
    console.log(`[MongoAPI] Updated ${result.modifiedCount} documents in ${collection}`);
    res.json({
      collection,
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      upsertedId: result.upsertedId
    });
  } catch (error) {
    console.error('Failed to update data:', error);
    res.status(500).json({ error: 'Failed to update data', details: error.message });
  }
});

const port = process.env.PORT || 5000;
app.listen(port, '0.0.0.0', () => {
  console.log(`Mongo API server running on http://0.0.0.0:${port}`);
  console.log(`Using MongoDB database: ${dbName}`);
});
