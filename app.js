// ==========================================
// ส่วนที่ 1: นำเข้า Firebase Modular SDK จาก CDN
// ==========================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import { getFirestore, doc, setDoc, getDoc, collection, addDoc, onSnapshot, query, orderBy, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";

// กำหนดการตั้งค่า Firebase
const firebaseConfig = {
    apiKey: "YOUR_API_KEY",
    authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
    projectId: "YOUR_PROJECT_ID",
    storageBucket: "YOUR_PROJECT_ID.appspot.com",
    messagingSenderId: "YOUR_SENDER_ID",
    appId: "YOUR_APP_ID"
};

// เช็คสถานะ Mock Mode (ถ้าไม่ได้ใส่ API Key จริง ให้จำลองการทำงาน)
const useMockData = firebaseConfig.apiKey === "YOUR_API_KEY";
let app, auth, db;

if (!useMockData) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
}

// ==========================================
// ส่วนที่ 2: ตรรกะการตรวจสอบสิทธิ์ (Role-based Auth Logic)
// ==========================================
/* 
 * อธิบายโค้ดส่วนนี้ (สำหรับรายงาน):
 * ระบบ Route Guard จะถูกเรียกใช้ทุกครั้งที่โหลดหน้าเว็บ (ยกเว้นหน้า login) 
 * เพื่อป้องกันผู้ใช้ที่ยังไม่ได้ล็อกอิน หรือพยายามเข้าหน้าเว็บที่ไม่ใช่สิทธิ์ของตนเอง
 * โดยอาศัยฟังก์ชัน onAuthStateChanged() ของ Firebase คอยดักฟังสถานะ (Session)
 * หากมี User ล็อกอินอยู่ ระบบจะนำ UID ไปดึงข้อมูล Role จาก Firestore (คอลเลกชัน 'users')
 * แล้วตรวจสอบว่า Role ตรงกับหน้าที่พยายามเข้าถึงหรือไม่ หากไม่ตรงจะถูก Redirect กลับทันที
 */
function checkAuthAndRoute() {
    const pageType = window.PAGE_TYPE; // รับค่าตัวแปรจากหน้า HTML เช่น 'login', 'student', 'teacher', 'admin'
    
    if (useMockData) {
        // [Mock Mode] จำลองสถานการณ์เมื่อไม่มี Firebase
        console.log("Running in Mock Mode. Bypassing Firebase Auth.");
        const mockRole = sessionStorage.getItem("mock_role");
        
        if ((pageType === "login" || pageType === "signup") && mockRole) {
            window.location.href = `${mockRole}.html`;
            return;
        }
        
        if (pageType !== "login" && pageType !== "signup") {
            if (!mockRole) {
                window.location.href = "login.html"; // ถ้ายังไม่ได้ล็อกอิน ให้เด้งกลับ
            } else if (pageType !== mockRole) {
                window.location.href = `${mockRole}.html`; // ถ้า Role ไม่ตรงกับหน้า ให้เด้งไปหน้าของตัวเอง
            }
        }
        
        // ถ้าผ่าน Route Guard แล้ว ให้รันฟังก์ชันของแต่ละหน้า
        if (pageType === 'teacher') initTeacherPage();
        if (pageType === 'student') initStudentPage();
        return;
    }

    // [Real Firebase Mode]
    onAuthStateChanged(auth, async (user) => {
        if (user) {
            // ดึงข้อมูล Role จาก Firestore
            try {
                const userDocRef = doc(db, "users", user.uid);
                const userDoc = await getDoc(userDocRef);
                
                if (userDoc.exists()) {
                    const role = userDoc.data().role; // 'student', 'teacher', 'admin'
                    
                    if (pageType === "login" || pageType === "signup") {
                        // ถ้าอยู่หน้า Login หรือ Signup แต่เข้าสู่ระบบแล้ว ให้ Redirect ตาม Role ทันที
                        window.location.href = `${role}.html`;
                    } else if (pageType !== role) {
                        // ถ้าอยู่หน้าอื่น แต่ Role ไม่ตรงกับหน้าเว็บ ให้ Redirect ไปหน้าของตัวเอง
                        alert("คุณไม่มีสิทธิ์เข้าถึงหน้านี้ ระบบจะพากลับไปยังหน้าของคุณ");
                        window.location.href = `${role}.html`;
                    } else {
                        // ถ้าถูกต้องทั้งหมด โหลดข้อมูลตามหน้านั้นๆ
                        if (role === 'teacher') initTeacherPage();
                        if (role === 'student') initStudentPage();
                    }
                } else {
                    console.error("No user data found in Firestore.");
                    if (pageType !== "login" && pageType !== "signup") window.location.href = "login.html";
                }
            } catch (error) {
                console.error("Error fetching user role:", error);
            }
        } else {
            // ถ้ายังไม่ได้ล็อกอิน ให้เด้งกลับไปหน้า login
            if (pageType !== "login" && pageType !== "signup") {
                window.location.href = "login.html";
            }
        }
    });
}

// ==========================================
// ส่วนที่ 3: ระบบ Login (จัดการ Event หน้า login.html)
// ==========================================
const loginForm = document.getElementById('login-form');
if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const email = document.getElementById('login-email').value;
        const password = document.getElementById('login-password').value;
        const errorDiv = document.getElementById('login-error');
        
        errorDiv.classList.add('hidden');

        if (useMockData) {
            // [Mock Mode] จำลอง Role ตามอีเมลที่กรอก
            let simulatedRole = "student";
            if (email.includes("teacher")) simulatedRole = "teacher";
            if (email.includes("admin")) simulatedRole = "admin";
            
            sessionStorage.setItem("mock_role", simulatedRole);
            window.location.href = `${simulatedRole}.html`;
            return;
        }

        // [Real Firebase Mode]
        try {
            await signInWithEmailAndPassword(auth, email, password);
            // เมื่อ Login สำเร็จ onAuthStateChanged จะทำงานและ Redirect ให้อัตโนมัติ
        } catch (error) {
            errorDiv.classList.remove('hidden');
            errorDiv.innerText = "อีเมลหรือรหัสผ่านไม่ถูกต้อง (Error: " + error.code + ")";
        }
    });
}

// ==========================================
// ส่วนที่ 3.1: ระบบ Signup (ลงทะเบียน)
// ==========================================
const signupForm = document.getElementById('signup-form');
if (signupForm) {
    signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = document.getElementById('signup-name').value;
        const email = document.getElementById('signup-email').value;
        const password = document.getElementById('signup-password').value;
        const role = document.getElementById('signup-role').value;
        const errorDiv = document.getElementById('signup-error');
        
        errorDiv.classList.add('hidden');

        if (useMockData) {
            // [Mock Mode] จำลองการสร้างบัญชี
            sessionStorage.setItem("mock_role", role);
            window.location.href = `${role}.html`;
            return;
        }

        // [Real Firebase Mode]
        try {
            // 1. สร้างบัญชีผู้ใช้ใน Firebase Auth
            const userCredential = await createUserWithEmailAndPassword(auth, email, password);
            const user = userCredential.user;
            
            // 2. สร้างเอกสารโปรไฟล์เก็บ Role ลงใน Firestore
            await setDoc(doc(db, "users", user.uid), {
                name: name,
                email: email,
                role: role,
                createdAt: serverTimestamp()
            });
            
            // เมื่อสำเร็จ onAuthStateChanged จะเด้งพากลับไปหน้า Dashboard เอง
        } catch (error) {
            errorDiv.classList.remove('hidden');
            errorDiv.innerText = "เกิดข้อผิดพลาด: " + error.message;
        }
    });
}

// ฟังก์ชันออกจากระบบ (Logout)
window.logoutUser = () => {
    if (useMockData) {
        sessionStorage.removeItem("mock_role");
        window.location.href = "login.html";
    } else {
        signOut(auth).then(() => {
            window.location.href = "login.html";
        }).catch((error) => console.error("Logout error", error));
    }
};

// เริ่มตรวจสอบสถานะทันทีเมื่อโหลดไฟล์
checkAuthAndRoute();


// ==========================================
// ส่วนที่ 4: ฟังก์ชันสำหรับหน้า Teacher Dashboard (ดัดแปลงจากของเดิม)
// ==========================================
let submissionsState = []; 
let currentAssignmentDue = null; 
let currentAssignmentTitle = "การบ้านคณิตศาสตร์ บทที่ 1";
let statusChartInstance = null; 

function initTeacherPage() {
    const assignmentForm = document.getElementById('assignment-form');
    if (assignmentForm) {
        assignmentForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const titleInput = document.getElementById('assignment-title').value;
            const dueInput = document.getElementById('assignment-due').value;
            const dueTimestamp = Math.floor(new Date(dueInput).getTime() / 1000);
            
            currentAssignmentTitle = titleInput;
            currentAssignmentDue = dueTimestamp;

            if (!useMockData) {
                await addDoc(collection(db, "assignments"), {
                    title: titleInput, dueDate: dueTimestamp, createdAt: serverTimestamp()
                });
                alert('สร้างภาระงานใหม่ในระบบคลาวด์เรียบร้อยแล้ว!');
            } else {
                alert(`[Mock Mode] สร้างภาระงาน:\nหัวข้อ: ${titleInput}`);
            }
            assignmentForm.reset();
        });
    }

    initRealtimeListenerForTeacher();
}

function initRealtimeListenerForTeacher() {
    if (!useMockData) {
        const q = query(collection(db, "submissions"), orderBy("dropTimestamp", "desc"));
        onSnapshot(q, (snapshot) => {
            submissionsState = [];
            snapshot.forEach((doc) => submissionsState.push({ id: doc.id, ...doc.data() }));
            renderTeacherDashboard();
        });
    } else {
        submissionsState = [
            { studentId: 'STD6901', studentName: 'นายสมชาย รักเรียน', assignmentTitle: 'การบ้านคณิตศาสตร์ บทที่ 1', dropTimestamp: Math.floor(Date.now()/1000) - 3600, status: 'ส่งแล้ว' },
            { studentId: 'STD6902', studentName: 'นางสาวสมศรี ขยันยิ่ง', assignmentTitle: 'การบ้านคณิตศาสตร์ บทที่ 1', dropTimestamp: Math.floor(Date.now()/1000) + 100, status: 'ส่งล่าช้า' }
        ];
        renderTeacherDashboard();
    }
}

function renderTeacherDashboard() {
    const tableBody = document.getElementById('teacher-table-body');
    if (!tableBody) return;

    tableBody.innerHTML = '';
    submissionsState.forEach((data, index) => {
        const dateObj = new Date(data.dropTimestamp * 1000);
        const statusBadge = data.status === "ส่งแล้ว" 
            ? `<span class="badge badge-success">ตรงเวลา</span>` 
            : `<span class="badge badge-danger">ล่าช้า</span>`;

        const tr = document.createElement('tr');
        tr.className = "hover:bg-slate-50 transition fade-in";
        tr.innerHTML = `
            <td class="px-6 py-4 font-semibold text-indigo-600">${data.studentId}</td>
            <td class="px-6 py-4 text-slate-800">${data.studentName}</td>
            <td class="px-6 py-4 text-slate-500">${data.assignmentTitle}</td>
            <td class="px-6 py-4 text-slate-500">${dateObj.toLocaleString('th-TH')}</td>
            <td class="px-6 py-4 text-center">${statusBadge}</td>
        `;
        tableBody.appendChild(tr);
    });

    // วาดกราฟ
    let onTimeCount = submissionsState.filter(i => i.status === "ส่งแล้ว").length;
    let lateCount = submissionsState.filter(i => i.status === "ส่งล่าช้า").length;

    document.getElementById('stat-ontime').innerText = onTimeCount;
    document.getElementById('stat-late').innerText = lateCount;

    const ctx = document.getElementById('statusChart').getContext('2d');
    if (statusChartInstance) statusChartInstance.destroy();
    
    // eslint-disable-next-line no-undef
    statusChartInstance = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['ส่งตรงเวลา', 'ส่งล่าช้า'],
            datasets: [{
                data: [onTimeCount, lateCount],
                backgroundColor: ['rgba(34, 197, 94, 0.85)', 'rgba(239, 68, 68, 0.85)']
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });
}


// ==========================================
// ส่วนที่ 5: ฟังก์ชันสำหรับหน้า Student Dashboard
// ==========================================
function initStudentPage() {
    // โหลดประวัติการส่งงานของนักเรียนตัวเอง
    if (useMockData) {
        const studentTable = document.getElementById('student-table-body');
        if (studentTable) {
            studentTable.innerHTML = `
                <tr class="hover:bg-slate-50">
                    <td class="px-6 py-4 text-slate-800">การบ้านคณิตศาสตร์ บทที่ 1</td>
                    <td class="px-6 py-4 text-slate-500">${new Date().toLocaleString('th-TH')}</td>
                    <td class="px-6 py-4"><span class="badge badge-success">ตรงเวลา</span></td>
                </tr>
            `;
        }
    }
}

// ปุ่ม IoT Simulator ในหน้า Student
window.studentSimulateDrop = async () => {
    const studentId = "STD-TEST";
    const studentName = "นักเรียน ทดสอบ";
    const currentTimestamp = Math.floor(Date.now() / 1000);
    
    const payload = {
        studentId, studentName,
        assignmentTitle: "การบ้านคณิตศาสตร์ บทที่ 1",
        dropTimestamp: currentTimestamp,
        status: "ส่งแล้ว"
    };

    if (!useMockData) {
        await addDoc(collection(db, "submissions"), payload);
        alert("จำลองการหย่อนสมุดสำเร็จ ข้อมูลบันทึกลง Cloud แล้ว");
    } else {
        alert("[Mock Mode] จำลองหย่อนสมุดสำเร็จ");
        const studentTable = document.getElementById('student-table-body');
        if (studentTable) {
            studentTable.innerHTML = `
                <tr class="hover:bg-slate-50 fade-in">
                    <td class="px-6 py-4 text-slate-800">การบ้านคณิตศาสตร์ บทที่ 1</td>
                    <td class="px-6 py-4 text-slate-500">${new Date().toLocaleString('th-TH')}</td>
                    <td class="px-6 py-4"><span class="badge badge-success">ตรงเวลา</span></td>
                </tr>
            ` + studentTable.innerHTML;
        }
    }
};
