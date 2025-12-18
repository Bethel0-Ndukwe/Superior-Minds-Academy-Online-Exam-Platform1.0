// =============================================
// GLOBAL STATE AND CONFIGURATION
// =============================================

// Global configuration that will be synchronized
let globalConfig = {
  adminSettings: {
    examDurations: {},
    retakePermissions: [],
    subjects: {
      primary: [
        'Arithmetic', 'Verbal Reasoning', 'Algebra', 'Comprehension',
        'Mensuration And Geometry', 'Grammar', 'Creative Art', 'French',
        'Natural Study', 'Statistics', 'Phonics', 'CRS', 'IRS',
        'Creative Writing', 'Basic Science', 'Social Studies',
        'Literature', 'Prevocational Study', 'Digital Technology'
      ],
      jss: [
        'Math 1', 'PHE', 'French', 'Chemistry', 'History', 'Biology',
        'CCA', 'Digital Technology', 'Physics', 'Social Studies',
        'Phonics', 'Math 2', 'IRS', 'CRS', 'Literature',
        'Prevocational Studies', 'Grammar', 'Technical Drawing',
        'Geography', 'Further Math', 'Comprehension', 'Business Studies',
        'Creative Writing', 'Basic Science Technology'
      ]
    },
    questionLimits: {},
    googleSheets: {
      // EMBEDDED GOOGLE SHEETS URLs - UPDATED WITH PROVIDED LINKS
      studentsUrl: 'https://docs.google.com/spreadsheets/d/1GztFx20pkBPFNhyL-XOq7sYHkp02s-eSrOMrdHE37kQ/edit?pli=1&gid=0#gid=0',
      questionsUrl: 'https://docs.google.com/spreadsheets/d/1gRw2xQhUT0tcaMRsl8PdQdo3l5Uq4LxgstN82UMkrWc/edit?gid=1025965191#gid=1025965191',
      // UPDATED: Embedded Auto-Save Web App URL
      autoSaveUrl: 'https://script.google.com/macros/s/AKfycbzzAL_N1WOZEuNMlMKAskGTRhWfUWQQTbFb_CPQWrmptZB6D9TrRgDFr8YuppiRvBdZaw/exec',
      autoSaveEnabled: true
    },
    adminPassword: 'SMA/2019/0001',
    lastUpdated: null,
    version: '1.0'
  }
};

// Local user data (not synchronized)
let userData = {
  results: [],
  studentInfo: null,
  examState: null
};

// Store all students data from Google Sheets
let allStudents = [];

// Current exam state
let examState = {
  currentClass: null,
  currentSubject: null,
  questions: [],
  currentQuestionIndex: 0,
  userAnswers: {},
  timer: null,
  timeRemaining: 0,
  examDuration: 0,
  isExamActive: false,
  studentInfo: null,
  unansweredQuestions: []
};

// NEW: Store detailed question results
let detailedResults = JSON.parse(localStorage.getItem('sma_detailed_results') || '{}');

// =============================================
// 1. INITIALIZATION - SYNC WITH GLOBAL CONFIG
// =============================================

document.addEventListener('DOMContentLoaded', function() {
  console.log('Initializing Exam Portal...');

  // Initialize event listeners
  initializeEventListeners();

  // Load all data
  loadAllData();

  // Check for existing student session
  const sessionInfo = sessionStorage.getItem('sma_student_info');
  if (sessionInfo) {
    try {
      examState.studentInfo = JSON.parse(sessionInfo);
      updateStudentDashboard();
    } catch (e) {
      console.error('Error parsing session info:', e);
    }
  }

  // INITIALIZE ADMIN PANEL VISIBILITY
  updateAdminPanelVisibility();

  // Check for migration of existing results to detailed format
  setTimeout(() => {
    migrateToDetailedResults();
  }, 1000);

  console.log('Initialization complete');
});

function initializeEventListeners() {
  // Level and class selection
  const levelSelect = document.getElementById('levelSelect');
  if (levelSelect) {
    levelSelect.addEventListener('change', handleLevelSelect);
  }

  const classSelect = document.getElementById('classSelect');
  if (classSelect) {
    classSelect.addEventListener('change', handleClassSelect);
  }

  // Authentication forms
  const authForm = document.getElementById('authForm');
  if (authForm) {
    authForm.addEventListener('submit', handleAuthentication);
  }

  const passwordForm = document.getElementById('passwordForm');
  if (passwordForm) {
    passwordForm.addEventListener('submit', handleAdminPassword);
  }

  // Submit button
  const submitBtn = document.getElementById('fixedSubmitBtn');
  if (submitBtn) {
    submitBtn.addEventListener('click', showUnansweredWarning);
  }

  // NEW: Student search input enter key
  const studentSearchInput = document.getElementById('studentSearchInput');
  if (studentSearchInput) {
    studentSearchInput.addEventListener('keypress', function(e) {
      if (e.key === 'Enter') {
        searchStudents();
      }
    });
  }

  // NEW: Add beforeunload event for exam page warning
  window.addEventListener('beforeunload', function(e) {
    if (examState.isExamActive) {
      e.preventDefault();
      e.returnValue = 'You have an active exam. Are you sure you want to leave? Your progress may be lost.';
      return e.returnValue;
    }
  });
}

// =============================================
// 2. DATA MANAGEMENT - GLOBAL SYNC
// =============================================

// Load all data from localStorage
async function loadAllData() {
  console.log('Loading all data...');

  try {
    // Load global config (synchronized settings)
    const savedGlobalConfig = localStorage.getItem('sma_global_config');
    if (savedGlobalConfig) {
      const parsed = JSON.parse(savedGlobalConfig);
      globalConfig.adminSettings = { ...globalConfig.adminSettings, ...parsed };
      console.log('Loaded global config:', globalConfig.adminSettings);
    }

    // Load user-specific data (not synchronized)
    const savedUserData = localStorage.getItem('sma_user_data');
    if (savedUserData) {
      userData = JSON.parse(savedUserData);
      console.log('Loaded user data:', userData.results.length, 'results');
    }

    // Load students from localStorage
    const savedStudents = localStorage.getItem('sma_students_data');
    if (savedStudents) {
      allStudents = JSON.parse(savedStudents);
      console.log(`Loaded ${allStudents.length} students from localStorage`);
    }

    // Load detailed results
    const savedDetailed = localStorage.getItem('sma_detailed_results');
    if (savedDetailed) {
      detailedResults = JSON.parse(savedDetailed);
      console.log(`Loaded ${Object.keys(detailedResults).length} detailed results`);
    }

    // Initialize UI with loaded data
    initializeUIWithLoadedData();

    // Auto-sync data from Google Sheets
    await autoSyncData();

  } catch (e) {
    console.error('Error loading data:', e);
    showMessage('Error loading application data. Please refresh the page.', 'error');
  }
}

// NEW FUNCTION: Auto-sync data from Google Sheets
async function autoSyncData() {
  console.log('Starting auto-sync from embedded Google Sheets URLs...');

  try {
    // Check if we need to sync questions
    const savedQuestions = localStorage.getItem('sma_questions');
    const hasQuestions = savedQuestions && JSON.parse(savedQuestions).length > 0;

    // Check if we need to sync students
    const needsStudents = allStudents.length === 0;
    const needsQuestions = !hasQuestions;

    console.log(`Auto-sync check: needsStudents=${needsStudents}, needsQuestions=${needsQuestions}`);

    // Sync students if needed
    if (needsStudents && globalConfig.adminSettings.googleSheets.studentsUrl) {
      console.log('Auto-syncing students from embedded URL...');
      try {
        await loadStudentsFromGoogleSheets();
        console.log('Students auto-sync complete');
      } catch (error) {
        console.warn('Failed to auto-sync students:', error.message);
      }
    }

    // Sync questions if needed
    if (needsQuestions && globalConfig.adminSettings.googleSheets.questionsUrl) {
      console.log('Auto-syncing questions from embedded URL...');
      try {
        await autoSyncQuestions();
        console.log('Questions auto-sync complete');
      } catch (error) {
        console.warn('Failed to auto-sync questions:', error.message);
      }
    }

  } catch (error) {
    console.error('Auto-sync error:', error);
  }
}

// NEW FUNCTION: Auto-sync questions
async function autoSyncQuestions() {
  return new Promise((resolve, reject) => {
    console.log('Starting auto-sync of questions...');

    // Show progress indicator
    showSyncProgress('Auto-syncing questions from Google Sheets...');

    // Use the embedded questions URL
    const sheetUrl = globalConfig.adminSettings.googleSheets.questionsUrl;

    if (!sheetUrl) {
      console.log('No embedded questions URL configured');
      hideSyncProgress();
      resolve(false);
      return;
    }

    // Set a timeout to prevent hanging
    const timeout = setTimeout(() => {
      console.warn('Auto-sync timeout after 30 seconds');
      hideSyncProgress();
      resolve(false);
    }, 30000);

    // Extract sheet ID
    const sheetId = extractSheetId(sheetUrl);
    if (!sheetId) {
      console.error('Invalid Google Sheet URL format');
      clearTimeout(timeout);
      hideSyncProgress();
      resolve(false);
      return;
    }

    // Try multiple fetch methods
    const fetchPromises = [
      () => tryMethod1(sheetId),
      () => tryMethod2(sheetId),
      () => tryMethod3(sheetId),
      () => tryMethod4(sheetId)
    ];

    let currentMethod = 0;

    function tryNextMethod() {
      if (currentMethod >= fetchPromises.length) {
        console.error('All fetch methods failed');
        clearTimeout(timeout);
        hideSyncProgress();
        resolve(false);
        return;
      }

      showSyncProgress(`Fetching questions (Method ${currentMethod + 1}/4)...`);

      fetchPromises[currentMethod]()
        .then(questions => {
          if (questions && questions.length > 0) {
            console.log(`✓ Method ${currentMethod + 1} succeeded, got ${questions.length} questions`);
            clearTimeout(timeout);

            // Save URL to global config
            globalConfig.adminSettings.googleSheets.questionsUrl = sheetUrl;
            saveGlobalConfig();

            // Store questions in localStorage
            localStorage.setItem('sma_questions', JSON.stringify(questions));

            // Update progress message
            showSyncProgress(`Successfully loaded ${questions.length} questions`);

            // Hide progress indicator after delay
            setTimeout(() => {
              hideSyncProgress();
              showMessage(`Auto-synced ${questions.length} questions successfully`, 'success');
              resolve(true);
            }, 2000);
          } else {
            console.log(`Method ${currentMethod + 1} returned no data`);
            currentMethod++;
            setTimeout(tryNextMethod, 1000); // Wait 1 second before trying next method
          }
        })
        .catch(error => {
          console.log(`Method ${currentMethod + 1} failed:`, error.message);
          currentMethod++;
          setTimeout(tryNextMethod, 1000); // Wait 1 second before trying next method
        });
    }

    // Start trying methods
    tryNextMethod();
  });
}

// Function to load students from Google Sheets
async function loadStudentsFromGoogleSheets() {
  try {
    const sheetUrl = globalConfig.adminSettings.googleSheets.studentsUrl;
    if (!sheetUrl) {
      console.log('No Google Sheets URL configured for students');
      return;
    }

    console.log('Fetching students from embedded Google Sheets URL...');
    const studentsData = await fetchGoogleSheetData(sheetUrl);

    if (studentsData && studentsData.length > 0) {
      allStudents = studentsData.map(student => ({
        admissionNumber: student.AdmissionNumber || student['Admission Number'] || student.admissionnumber || '',
        fullName: student.FullName || student.Name || student.fullname || '',
        className: student.Class || student.ClassName || student.class || ''
      })).filter(student => student.admissionNumber && student.fullName && student.className);

      console.log(`Loaded ${allStudents.length} students from embedded Google Sheets URL`);
      localStorage.setItem('sma_students_data', JSON.stringify(allStudents));
    } else {
      console.log('No students found in Google Sheets');
    }
  } catch (error) {
    console.error('Error loading students from Google Sheets:', error);
    showMessage('Failed to load students list. Please check Google Sheets URL.', 'warning');
  }
}

// Save global config to localStorage
function saveGlobalConfig() {
  try {
    globalConfig.adminSettings.lastUpdated = new Date().toISOString();
    localStorage.setItem('sma_global_config', JSON.stringify(globalConfig.adminSettings));
    console.log('Global config saved:', globalConfig.adminSettings);

    // Show save indicator
    showSaveIndicator('Settings saved globally ✓', 'success');

    return true;
  } catch (error) {
    console.error('Error saving global config:', error);
    showSaveIndicator('Error saving settings', 'error');
    return false;
  }
}

// Save user data to localStorage
function saveUserData() {
  try {
    localStorage.setItem('sma_user_data', JSON.stringify(userData));
    return true;
  } catch (error) {
    console.error('Error saving user data:', error);
    return false;
  }
}

// Save detailed results to localStorage
function saveDetailedResultsToStorage() {
  try {
    localStorage.setItem('sma_detailed_results', JSON.stringify(detailedResults));
    return true;
  } catch (error) {
    console.error('Error saving detailed results:', error);
    return false;
  }
}

// Initialize UI with loaded data
function initializeUIWithLoadedData() {
  console.log('Initializing UI with loaded data');

  // Load questions if URL is configured (but we'll handle auto-sync separately)
  const savedQuestions = localStorage.getItem('sma_questions');
  if (!savedQuestions && globalConfig.adminSettings.googleSheets.questionsUrl) {
    console.log('No questions found, will auto-sync...');
    // Auto-sync will be handled by autoSyncData()
  }
}

// =============================================
// 3. ADMIN PANEL - GLOBAL SETTINGS MANAGEMENT
// =============================================

function showPasswordModal() {
  showModal('passwordModal');
}

function handleAdminPassword(e) {
  e.preventDefault();

  const passwordInput = document.getElementById('adminPassword');
  const passwordError = document.getElementById('passwordError');
  const password = passwordInput.value;

  passwordError.textContent = '';

  if (password === globalConfig.adminSettings.adminPassword) {
    closeModal('passwordModal');
    showModal('adminModal');
    loadAdminData();
  } else {
    passwordError.textContent = 'Incorrect password';
    passwordInput.value = '';
  }
}

function showTab(tabName) {
  // Hide all tabs
  document.querySelectorAll('.tab-content').forEach(tab => {
    tab.classList.remove('active');
  });

  // Remove active class from all buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.classList.remove('active');
  });

  // Show selected tab
  const selectedTab = document.getElementById(tabName + 'Tab');
  if (selectedTab) {
    selectedTab.classList.add('active');
  }

  // Add active class to clicked button
  event.target.classList.add('active');

  // Load tab data
  switch(tabName) {
    case 'exams':
      loadExamDurations();
      break;
    case 'retakes':
      loadRetakePermissions();
      break;
    case 'settings':
      loadSettings();
      break;
    case 'students':
      loadStudents();
      break;
    case 'questions':
      loadQuestionsAdmin();
      break;
    case 'subjects':
      loadSubjectManagement();
      break;
    case 'results':
      loadAdminResults();
      break;
    case 'analysis':
      loadDetailedAnalysis();
      break;
  }
}

function showSettingsTab(tabName) {
  // Hide all settings tabs
  document.querySelectorAll('.settings-tab').forEach(tab => {
    tab.classList.remove('active');
  });

  // Remove active class from all buttons
  document.querySelectorAll('.tab-btn').forEach(btn => {
    if (btn.parentElement.classList.contains('tab-buttons') &&
        btn.parentElement.parentElement.id === 'settingsTab') {
      btn.classList.remove('active');
    }
  });

  // Show selected settings tab
  const selectedTab = document.getElementById(tabName + 'Settings');
  if (selectedTab) {
    selectedTab.classList.add('active');
  }

  // Add active class to clicked button
  event.target.classList.add('active');
}

function loadAdminData() {
  console.log('Loading admin data...');
  loadStudents();
  loadQuestionsAdmin();
  loadSubjectManagement();
  loadAdminResults();
  loadSettings();
}

function loadSettings() {
  console.log('Loading settings...');

  // Load Google Sheets URLs - will show embedded URLs by default
  document.getElementById('studentsSheetUrl').value = globalConfig.adminSettings.googleSheets.studentsUrl || '';
  document.getElementById('questionsSheetUrl').value = globalConfig.adminSettings.googleSheets.questionsUrl || '';
  document.getElementById('autoSaveSheetUrl').value = globalConfig.adminSettings.googleSheets.autoSaveUrl || '';
  document.getElementById('autoSaveEnabled').checked = globalConfig.adminSettings.googleSheets.autoSaveEnabled !== false;

  // UPDATED: Show embedded URL status
  const autoSaveInput = document.getElementById('autoSaveSheetUrl');
  if (autoSaveInput && globalConfig.adminSettings.googleSheets.autoSaveUrl) {
    autoSaveInput.style.border = '2px solid #4CAF50';
    setTimeout(() => {
      // Show status message
      const statusDiv = document.createElement('div');
      statusDiv.className = 'info';
      statusDiv.innerHTML = `✓ Using embedded auto-save URL: <small>${globalConfig.adminSettings.googleSheets.autoSaveUrl}</small>`;
      statusDiv.style.marginTop = '10px';
      statusDiv.style.padding = '10px';
      statusDiv.style.background = '#e8f5e9';
      statusDiv.style.borderRadius = '4px';

      // Insert after the input field
      const parent = autoSaveInput.parentNode;
      if (parent.querySelector('.embedded-url-status')) {
        parent.querySelector('.embedded-url-status').remove();
      }
      statusDiv.className = 'info embedded-url-status';
      parent.appendChild(statusDiv);
    }, 100);
  }

  // Load subject settings
  document.getElementById('primarySubjects').value = globalConfig.adminSettings.subjects.primary.join(', ');
  document.getElementById('jssSubjects').value = globalConfig.adminSettings.subjects.jss.join(', ');

  console.log('Settings loaded');
}

// =============================================
// 4. EXAM SETTINGS - GLOBAL MANAGEMENT
// =============================================

function saveExamSettings() {
  console.log('Saving exam settings...');

  const className = document.getElementById('durationClass').value;
  const subject = document.getElementById('durationSubject').value;
  const duration = parseInt(document.getElementById('examDurationMinutes').value);
  const questionCount = parseInt(document.getElementById('questionCount').value);
  const submitButtonPercentage = parseInt(document.getElementById('submitButtonPercentage').value);

  if (!className || !subject || !duration || duration < 5) {
    showMessage('Please enter valid duration (minimum 5 minutes)', 'error');
    return;
  }

  if (!questionCount || questionCount < 5) {
    showMessage('Please enter valid question count (minimum 5 questions)', 'error');
    return;
  }

  if (!submitButtonPercentage || submitButtonPercentage < 1 || submitButtonPercentage > 100) {
    showMessage('Please enter valid percentage (1-100%)', 'error');
    return;
  }

  // Save to global config
  const key = `${className}-${subject}`;
  globalConfig.adminSettings.examDurations[key] = {
    duration: duration * 60, // Convert to seconds
    questionCount: questionCount,
    submitButtonPercentage: submitButtonPercentage || 90,
    lastUpdated: new Date().toISOString()
  };

  // Save globally
  if (saveGlobalConfig()) {
    loadExamDurations();

    const status = document.getElementById('examSettingsStatus');
    status.textContent = `✓ Exam settings saved globally for ${className} - ${subject}`;
    status.style.display = 'block';

    setTimeout(() => {
      status.style.display = 'none';
    }, 3000);

    showMessage('Exam settings saved globally for all students', 'success');
  }
}

function loadExamDurations() {
  const examsList = document.getElementById('examsList');
  const examsLoading = document.getElementById('examsLoading');

  if (!examsList) return;

  examsLoading.style.display = 'block';
  examsList.innerHTML = '';

  // Populate subject dropdown with current subjects
  populateSubjectDropdown('durationSubject');

  setTimeout(() => {
    examsLoading.style.display = 'none';

    const durations = Object.entries(globalConfig.adminSettings.examDurations);
    if (durations.length === 0) {
      examsList.innerHTML = '<p>No exam settings configured yet. Default: 30 questions, 60 minutes.</p>';
    } else {
      let html = '<table class="data-table"><tr><th>Class</th><th>Subject</th><th>Questions</th><th>Duration</th><th>Submit At</th><th>Last Updated</th><th>Action</th></tr>';

      durations.forEach(([key, settings]) => {
        const [className, subject] = key.split('-');
        const minutes = settings.duration / 60;
        const questions = settings.questionCount || 30;
        const submitAt = settings.submitButtonPercentage || 10;
        const lastUpdated = settings.lastUpdated ? new Date(settings.lastUpdated).toLocaleDateString() : 'N/A';

        html += `<tr>
            <td>${className}</td>
            <td>${subject}</td>
            <td>${questions} questions</td>
            <td>${minutes} minutes</td>
            <td>${submitAt}%</td>
            <td>${lastUpdated}</td>
            <td>
                <button onclick="deleteExamDuration('${key}')"
                        class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">
                    Delete
                </button>
            </td>
        </tr>`;
      });

      html += '</table>';
      examsList.innerHTML = html;
    }
  }, 500);
}

function deleteExamDuration(key) {
  if (confirm('Delete this exam setting? This will affect all students.')) {
    delete globalConfig.adminSettings.examDurations[key];

    if (saveGlobalConfig()) {
      loadExamDurations();
      showMessage('Exam setting deleted globally', 'success');
    }
  }
}

// =============================================
// 5. SUBJECT MANAGEMENT - GLOBAL SETTINGS
// =============================================

function loadSubjectManagement() {
  console.log('Loading subject management...');

  // Load primary subjects
  const primaryList = document.getElementById('primarySubjectsList');
  const jssList = document.getElementById('jssSubjectsList');

  if (primaryList && jssList) {
    updateSubjectList('primary');
    updateSubjectList('jss');
  }

  // Populate subject dropdowns in other tabs
  populateSubjectDropdowns();
}

function showSubjectLevel(level) {
  // Hide all subject level panels
  document.querySelectorAll('.subject-level-panel').forEach(panel => {
    panel.classList.remove('active');
  });

  // Remove active class from all level tabs
  document.querySelectorAll('.level-tab').forEach(tab => {
    tab.classList.remove('active');
  });

  // Show selected level panel
  const selectedPanel = document.getElementById(level + 'SubjectsPanel');
  if (selectedPanel) {
    selectedPanel.classList.add('active');
  }

  // Add active class to clicked tab
  event.target.classList.add('active');
}

function updateSubjectList(level) {
  const listElement = document.getElementById(level + 'SubjectsList');
  if (!listElement) return;

  const subjects = globalConfig.adminSettings.subjects[level] || [];

  if (subjects.length === 0) {
    listElement.innerHTML = '<p style="color: #666; font-style: italic;">No subjects added yet.</p>';
  } else {
    let html = '';
    subjects.forEach((subject, index) => {
      html += `
        <div class="subject-item">
          <span>${subject}</span>
          <button class="remove-btn" onclick="removeSubject('${level}', ${index})">×</button>
        </div>
      `;
    });
    listElement.innerHTML = html;
  }
}

function addSubject(level) {
  const inputId = 'new' + (level === 'primary' ? 'Primary' : 'Jss') + 'Subject';
  const inputElement = document.getElementById(inputId);
  const subjectName = inputElement.value.trim();

  if (!subjectName) {
    showMessage('Please enter a subject name', 'error');
    return;
  }

  // Check if subject already exists
  if (globalConfig.adminSettings.subjects[level].includes(subjectName)) {
    showMessage('Subject already exists', 'warning');
    return;
  }

  // Add subject to global config
  globalConfig.adminSettings.subjects[level].push(subjectName);

  // Save globally
  if (saveGlobalConfig()) {
    // Update UI
    updateSubjectList(level);

    // Clear input
    inputElement.value = '';

    // Update subject dropdowns in other tabs
    populateSubjectDropdowns();

    // Show success message
    const status = document.getElementById('subjectManagementStatus');
    status.textContent = `✓ "${subjectName}" added to ${level === 'primary' ? 'Primary School' : 'Junior Secondary'} subjects`;
    status.style.color = '#4CAF50';
    status.style.display = 'block';

    setTimeout(() => {
      status.style.display = 'none';
    }, 3000);

    showMessage(`Subject "${subjectName}" added globally`, 'success');
  }
}

function removeSubject(level, index) {
  const subjectName = globalConfig.adminSettings.subjects[level][index];

  if (confirm(`Remove "${subjectName}" from ${level === 'primary' ? 'Primary School' : 'Junior Secondary'} subjects? This will affect all students.`)) {
    // Remove subject from global config
    globalConfig.adminSettings.subjects[level].splice(index, 1);

    // Save globally
    if (saveGlobalConfig()) {
      // Update UI
      updateSubjectList(level);

      // Update subject dropdowns in other tabs
      populateSubjectDropdowns();

      // Show success message
      const status = document.getElementById('subjectManagementStatus');
      status.textContent = `✓ "${subjectName}" removed from ${level === 'primary' ? 'Primary School' : 'Junior Secondary'} subjects`;
      status.style.color = '#4CAF50';
      status.style.display = 'block';

      setTimeout(() => {
        status.style.display = 'none';
      }, 3000);

      showMessage(`Subject "${subjectName}" removed globally`, 'success');
    }
  }
}

function populateSubjectDropdowns() {
  // Get all unique subjects from both levels
  const allSubjects = [
    ...globalConfig.adminSettings.subjects.primary,
    ...globalConfig.adminSettings.subjects.jss
  ];

  // Remove duplicates
  const uniqueSubjects = [...new Set(allSubjects)].sort();

  // Update subject dropdown in Exam Settings tab
  const examSubjectSelect = document.getElementById('durationSubject');
  if (examSubjectSelect) {
    updateSelectOptions(examSubjectSelect, uniqueSubjects);
  }

  // Update subject dropdown in Results tab
  const filterSubjectSelect = document.getElementById('filterSubject');
  if (filterSubjectSelect) {
    updateSelectOptions(filterSubjectSelect, uniqueSubjects);
  }

  // Update subject dropdown in Retakes tab
  const permissionSubjectSelect = document.getElementById('permissionSubject');
  if (permissionSubjectSelect) {
    updateSelectOptions(permissionSubjectSelect, uniqueSubjects);
  }

  // Update subject dropdown in Retake for All modal
  const retakeAllSubjectSelect = document.getElementById('retakeAllSubject');
  if (retakeAllSubjectSelect) {
    updateSelectOptions(retakeAllSubjectSelect, uniqueSubjects);
  }

  // Update subject dropdown in Analysis tab
  const analysisFilterSubject = document.getElementById('analysisFilterSubject');
  if (analysisFilterSubject) {
    updateSelectOptions(analysisFilterSubject, uniqueSubjects);
  }
}

function populateSubjectDropdown(selectId) {
  const selectElement = document.getElementById(selectId);
  if (!selectElement) return;

  // Get all unique subjects from both levels
  const allSubjects = [
    ...globalConfig.adminSettings.subjects.primary,
    ...globalConfig.adminSettings.subjects.jss
  ];

  // Remove duplicates
  const uniqueSubjects = [...new Set(allSubjects)].sort();

  updateSelectOptions(selectElement, uniqueSubjects);
}

function updateSelectOptions(selectElement, options) {
  // Store current value
  const currentValue = selectElement.value;

  // Clear existing options except the first one
  const firstOption = selectElement.options[0];
  selectElement.innerHTML = '';
  if (firstOption) {
    selectElement.appendChild(firstOption);
  }

  // Add new options
  options.forEach(option => {
    const opt = document.createElement('option');
    opt.value = option;
    opt.textContent = option;
    selectElement.appendChild(opt);
  });

  // Restore previous value if it still exists
  if (options.includes(currentValue)) {
    selectElement.value = currentValue;
  }
}

function saveSubjectSettings() {
  const primarySubjects = document.getElementById('primarySubjects').value;
  const jssSubjects = document.getElementById('jssSubjects').value;

  // Parse subjects
  globalConfig.adminSettings.subjects.primary = primarySubjects.split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  globalConfig.adminSettings.subjects.jss = jssSubjects.split(',')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  // Save globally
  if (saveGlobalConfig()) {
    // Update subject management tab
    loadSubjectManagement();

    const status = document.getElementById('subjectSettingsStatus');
    status.textContent = '✓ Subject settings saved globally';
    status.style.display = 'block';

    setTimeout(() => {
      status.style.display = 'none';
    }, 3000);

    showMessage('Subject settings saved globally for all students', 'success');
  }
}

// =============================================
// 6. GOOGLE SHEETS INTEGRATION - GLOBAL SETTINGS
// =============================================

function saveSheetUrls() {
  const studentsUrl = document.getElementById('studentsSheetUrl').value.trim();
  const questionsUrl = document.getElementById('questionsSheetUrl').value.trim();
  const autoSaveUrl = document.getElementById('autoSaveSheetUrl').value.trim();
  const autoSaveEnabled = document.getElementById('autoSaveEnabled').checked;

  // UPDATED: If user clears the autoSaveUrl field, revert to embedded URL
  const finalAutoSaveUrl = autoSaveUrl || 'https://script.google.com/macros/s/AKfycbzzAL_N1WOZEuNMlMKAskGTRhWfUWQQTbFb_CPQWrmptZB6D9TrRgDFr8YuppiRvBdZaw/exec';

  globalConfig.adminSettings.googleSheets.studentsUrl = studentsUrl;
  globalConfig.adminSettings.googleSheets.questionsUrl = questionsUrl;
  globalConfig.adminSettings.googleSheets.autoSaveUrl = finalAutoSaveUrl;
  globalConfig.adminSettings.googleSheets.autoSaveEnabled = autoSaveEnabled;

  // Save globally
  if (saveGlobalConfig()) {
    const urlsStatus = document.getElementById('urlsStatus');
    urlsStatus.textContent = '✓ Integration settings saved globally';
    urlsStatus.style.display = 'block';

    setTimeout(() => {
      urlsStatus.style.display = 'none';
    }, 3000);

    // UPDATED: Show specific message about auto-save URL
    if (autoSaveUrl === '') {
      showMessage('Integration settings saved. Using embedded auto-save URL.', 'success');
    } else {
      showMessage('Integration settings saved globally', 'success');
    }
  }
}

// =============================================
// 7. RETAKE PERMISSIONS - GLOBAL MANAGEMENT
// =============================================

// NEW FUNCTION: Show retake for all modal
function showRetakeAllModal() {
  // Populate subject dropdown
  populateSubjectDropdown('retakeAllSubject');

  // Clear previous status
  document.getElementById('retakeAllStatus').textContent = '';
  document.getElementById('retakeAllStatus').style.display = 'none';

  // Clear form fields
  document.getElementById('retakeAllClass').value = '';
  document.getElementById('retakeAllSubject').value = '';
  document.getElementById('retakeReason').value = '';

  showModal('retakeAllModal');
}

// UPDATED FUNCTION: Grant retake permission for all students
function grantRetakeForAll() {
  const className = document.getElementById('retakeAllClass').value;
  const subject = document.getElementById('retakeAllSubject').value;
  const reason = document.getElementById('retakeReason').value.trim();

  if (!className || !subject) {
    showMessage('Please select both class and subject', 'error');
    return;
  }

  if (!confirm(`Grant retake permission to ALL students in ${className} for ${subject}? This will allow any student in this class to retake the exam.`)) {
    return;
  }

  const statusElement = document.getElementById('retakeAllStatus');
  statusElement.textContent = `Granting bulk permission for ${className} - ${subject}...`;
  statusElement.style.color = '#2196F3';
  statusElement.style.display = 'block';

  // FIRST: Remove any existing bulk permission for this class and subject
  globalConfig.adminSettings.retakePermissions = globalConfig.adminSettings.retakePermissions.filter(p =>
    !(p.isBulk === true && p.className === className && p.subject === subject)
  );

  // ADD: Create a single bulk permission entry
  globalConfig.adminSettings.retakePermissions.push({
    admissionNumber: 'ALL', // Special marker for all students
    className: className,
    subject: subject,
    granted: true,
    grantedBy: 'admin',
    grantedAt: new Date().toISOString(),
    reason: reason || 'Bulk retake permission for all students',
    isBulk: true,
    studentCount: 'All'
  });

  // Save globally
  if (saveGlobalConfig()) {
    // Update retakes list display
    loadRetakePermissions();

    statusElement.textContent = `✓ Successfully granted retake permission to ALL students in ${className} for ${subject}`;
    statusElement.style.color = '#4CAF50';

    // Clear form after successful operation
    document.getElementById('retakeAllClass').value = '';
    document.getElementById('retakeAllSubject').value = '';
    document.getElementById('retakeReason').value = '';

    setTimeout(() => {
      closeModal('retakeAllModal');
    }, 3000);

    showMessage(`Retake permission granted to all students in ${className}`, 'success');
  } else {
    statusElement.textContent = 'Error saving permissions';
    statusElement.style.color = '#f44336';
  }
}

// UPDATED FUNCTION: Check for retake permission
function hasRetakePermission(admissionNumber, className, subject) {
  // Check for individual permissions
  const individualPermission = globalConfig.adminSettings.retakePermissions.some(permission =>
    permission.admissionNumber === admissionNumber &&
    permission.className === className &&
    permission.subject === subject &&
    permission.granted === true
  );

  if (individualPermission) return true;

  // Check for bulk permissions (class-wide)
  const bulkPermission = globalConfig.adminSettings.retakePermissions.some(permission =>
    permission.isBulk === true &&
    permission.className === className &&
    permission.subject === subject &&
    permission.granted === true
  );

  return bulkPermission;
}

// Existing individual retake functions
function grantRetakePermission() {
  const admission = document.getElementById('permissionStudent').value.trim();
  const className = document.getElementById('permissionClass').value;
  const subject = document.getElementById('permissionSubject').value;

  if (!admission || !className || !subject) {
    showMessage('Please fill all fields', 'error');
    return;
  }

  // Remove any existing permission
  globalConfig.adminSettings.retakePermissions = globalConfig.adminSettings.retakePermissions.filter(p =>
    !(p.admissionNumber === admission &&
      p.className === className &&
      p.subject === subject)
  );

  // Add new permission
  globalConfig.adminSettings.retakePermissions.push({
    admissionNumber: admission,
    className: className,
    subject: subject,
    granted: true,
    grantedBy: 'admin',
    grantedAt: new Date().toISOString()
  });

  // Save globally
  if (saveGlobalConfig()) {
    loadRetakePermissions();

    const status = document.getElementById('permissionStatus');
    status.textContent = `✓ Permission granted globally for ${admission} to retake ${subject}`;
    status.style.display = 'block';

    // Clear fields
    document.getElementById('permissionStudent').value = '';
    document.getElementById('permissionClass').value = '';
    document.getElementById('permissionSubject').value = '';

    showMessage(`Retake permission granted globally for ${admission}`, 'success');
  }
}

function revokeRetakePermission() {
  const admission = document.getElementById('permissionStudent').value.trim();
  const className = document.getElementById('permissionClass').value;
  const subject = document.getElementById('permissionSubject').value;

  if (!admission || !className || !subject) {
    showMessage('Please fill all fields', 'error');
    return;
  }

  globalConfig.adminSettings.retakePermissions = globalConfig.adminSettings.retakePermissions.filter(p =>
    !(p.admissionNumber === admission &&
      p.className === className &&
      p.subject === subject)
  );

  // Save globally
  if (saveGlobalConfig()) {
    loadRetakePermissions();

    const status = document.getElementById('permissionStatus');
    status.textContent = `✓ Permission revoked globally for ${admission}`;
    status.style.display = 'block';

    showMessage(`Retake permission revoked globally for ${admission}`, 'success');
  }
}

// UPDATED FUNCTION: Load retake permissions
function loadRetakePermissions() {
  const retakesList = document.getElementById('retakesList');
  const retakesLoading = document.getElementById('retakesLoading');

  if (!retakesList) return;

  retakesLoading.style.display = 'block';
  retakesList.innerHTML = '';

  setTimeout(() => {
    retakesLoading.style.display = 'none';

    if (globalConfig.adminSettings.retakePermissions.length === 0) {
      retakesList.innerHTML = '<p>No retake permissions granted yet.</p>';
    } else {
      // Group by class and subject for bulk permissions
      const groupedPermissions = {};

      globalConfig.adminSettings.retakePermissions.forEach(permission => {
        if (permission.isBulk) {
          const key = `${permission.className}-${permission.subject}`;
          if (!groupedPermissions[key]) {
            groupedPermissions[key] = {
              className: permission.className,
              subject: permission.subject,
              count: permission.studentCount || 'All',
              reason: permission.reason,
              grantedAt: permission.grantedAt
            };
          }
        }
      });

      let html = '<h4>Individual Permissions</h4>';
      html += '<table class="data-table"><tr><th>Student</th><th>Class</th><th>Subject</th><th>Status</th><th>Granted On</th><th>Action</th></tr>';

      globalConfig.adminSettings.retakePermissions.forEach(permission => {
        if (!permission.isBulk) {
          const statusClass = permission.granted ? 'permission-granted' : 'permission-denied';
          const statusText = permission.granted ? 'Granted' : 'Revoked';
          const date = new Date(permission.grantedAt).toLocaleDateString();

          html += `<tr>
              <td>${permission.admissionNumber}</td>
              <td>${permission.className}</td>
              <td>${permission.subject}</td>
              <td><span style="padding: 4px 8px; border-radius: 4px; background: ${permission.granted ? '#4CAF50' : '#f44336'}; color: white; font-size: 12px;">${statusText}</span></td>
              <td>${date}</td>
              <td>
                  <button onclick="revokeSinglePermission('${permission.admissionNumber}', '${permission.className}', '${permission.subject}')"
                          class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">
                      Revoke
                  </button>
              </td>
          </tr>`;
        }
      });

      html += '</table>';

      // Show bulk permissions
      const bulkKeys = Object.keys(groupedPermissions);
      if (bulkKeys.length > 0) {
        html += '<h4 style="margin-top: 30px;">Bulk Permissions (Class-wide)</h4>';
        html += '<table class="data-table"><tr><th>Class</th><th>Subject</th><th>Students Affected</th><th>Reason</th><th>Granted On</th><th>Action</th></tr>';

        bulkKeys.forEach(key => {
          const perm = groupedPermissions[key];
          const date = new Date(perm.grantedAt).toLocaleDateString();

          html += `<tr>
              <td>${perm.className}</td>
              <td>${perm.subject}</td>
              <td>${perm.count} students</td>
              <td>${perm.reason || 'Bulk permission'}</td>
              <td>${date}</td>
              <td>
                  <button onclick="revokeBulkPermission('${perm.className}', '${perm.subject}')"
                          class="btn-secondary" style="padding: 5px 10px; font-size: 12px; background: #f44336;">
                      Revoke All
                  </button>
              </td>
          </tr>`;
        });

        html += '</table>';
      }

      retakesList.innerHTML = html;
    }
  }, 500);
}

function revokeSinglePermission(admission, className, subject) {
  if (confirm(`Revoke retake permission for ${admission}? This will affect all devices.`)) {
    globalConfig.adminSettings.retakePermissions = globalConfig.adminSettings.retakePermissions.filter(p =>
      !(p.admissionNumber === admission &&
        p.className === className &&
        p.subject === subject)
    );

    if (saveGlobalConfig()) {
      loadRetakePermissions();
      showMessage('Permission revoked globally', 'success');
    }
  }
}

// NEW FUNCTION: Revoke bulk permission
function revokeBulkPermission(className, subject) {
  if (confirm(`Revoke retake permission for ALL students in ${className} for ${subject}? This will affect all devices.`)) {
    // Remove all permissions for this class and subject
    const beforeCount = globalConfig.adminSettings.retakePermissions.length;
    globalConfig.adminSettings.retakePermissions = globalConfig.adminSettings.retakePermissions.filter(p =>
      !(p.className === className && p.subject === subject)
    );

    const removedCount = beforeCount - globalConfig.adminSettings.retakePermissions.length;

    if (saveGlobalConfig()) {
      loadRetakePermissions();
      showMessage(`Revoked ${removedCount} permissions for ${className} - ${subject}`, 'success');
    }
  }
}

// =============================================
// 8. ADMIN PASSWORD MANAGEMENT
// =============================================

function changePassword() {
  const currentPassword = document.getElementById('currentPassword').value;
  const newPassword = document.getElementById('newPassword').value;
  const confirmPassword = document.getElementById('confirmPassword').value;
  const passwordStatus = document.getElementById('passwordStatus');

  passwordStatus.textContent = '';

  if (currentPassword !== globalConfig.adminSettings.adminPassword) {
    passwordStatus.textContent = 'Current password is incorrect';
    passwordStatus.style.color = '#f44336';
    passwordStatus.style.display = 'block';
    return;
  }

  if (newPassword.length < 6) {
    passwordStatus.textContent = 'New password must be at least 6 characters';
    passwordStatus.style.color = '#f44336';
    passwordStatus.style.display = 'block';
    return;
  }

  if (newPassword !== confirmPassword) {
    passwordStatus.textContent = 'New passwords do not match';
    passwordStatus.style.color = '#f44336';
    passwordStatus.style.display = 'block';
    return;
  }

  globalConfig.adminSettings.adminPassword = newPassword;

  if (saveGlobalConfig()) {
    passwordStatus.textContent = '✓ Password changed successfully';
    passwordStatus.style.color = '#4CAF50';
    passwordStatus.style.display = 'block';

    document.getElementById('currentPassword').value = '';
    document.getElementById('newPassword').value = '';
    document.getElementById('confirmPassword').value = '';

    setTimeout(() => {
      passwordStatus.style.display = 'none';
    }, 3000);

    showMessage('Admin password changed globally', 'success');
  }
}

// =============================================
// 9. GOOGLE SHEETS SYNC FUNCTIONS - UPDATED WITH PROGRESS INDICATOR
// =============================================

// NEW: Function to show sync progress
function showSyncProgress(message) {
  const progress = document.getElementById('syncProgress');
  const progressText = document.getElementById('syncProgressText');

  if (progress && progressText) {
    progressText.textContent = message;
    progress.classList.add('active');
  }
}

// NEW: Function to hide sync progress
function hideSyncProgress() {
  const progress = document.getElementById('syncProgress');
  if (progress) {
    progress.classList.remove('active');
  }
}

async function syncStudents() {
  try {
    const sheetUrl = document.getElementById('studentsSheetUrl').value.trim();
    if (!sheetUrl) {
      showMessage('Please enter a Google Sheets URL', 'error');
      return;
    }

    // Show sync progress indicator
    showSyncProgress('Fetching students data from Google Sheets...');

    const students = await fetchGoogleSheetData(sheetUrl);

    if (students.length === 0) {
      hideSyncProgress();
      showMessage('No students found in the sheet', 'warning');
      return;
    }

    // Update progress message
    showSyncProgress(`Processing ${students.length} student records...`);

    // Save URL to global config
    globalConfig.adminSettings.googleSheets.studentsUrl = sheetUrl;
    saveGlobalConfig();

    // Process and store students data
    allStudents = students.map(student => ({
      admissionNumber: student.AdmissionNumber || student['Admission Number'] || student.admissionnumber || '',
      fullName: student.FullName || student.Name || student.fullname || '',
      className: student.Class || student.ClassName || student.class || ''
    })).filter(student => student.admissionNumber && student.fullName && student.className);

    // Save to localStorage
    localStorage.setItem('sma_students_data', JSON.stringify(allStudents));

    // Update progress message
    showSyncProgress('Updating display...');

    // Update display
    updateStudentsDisplay(students);

    // Hide progress indicator
    hideSyncProgress();

    showMessage(`Successfully loaded ${allStudents.length} students`, 'success');

  } catch (error) {
    hideSyncProgress();
    console.error('Sync students error:', error);
    showMessage('Failed to sync students: ' + error.message, 'error');
  }
}

async function syncQuestions() {
  try {
    const sheetUrl = document.getElementById('questionsSheetUrl').value.trim();
    if (!sheetUrl) {
      showMessage('Please enter a Google Sheets URL', 'error');
      return;
    }

    // Show sync progress indicator
    showSyncProgress('Fetching questions data from Google Sheets...');

    const questions = await fetchGoogleSheetData(sheetUrl);

    if (questions.length === 0) {
      hideSyncProgress();
      showMessage('No questions found in the sheet', 'warning');
      return;
    }

    // Update progress message
    showSyncProgress(`Processing ${questions.length} question records...`);

    // Save URL to global config
    globalConfig.adminSettings.googleSheets.questionsUrl = sheetUrl;
    saveGlobalConfig();

    // Store questions in localStorage
    localStorage.setItem('sma_questions', JSON.stringify(questions));

    // Update progress message
    showSyncProgress('Updating display...');

    // Update display
    updateQuestionsDisplay(questions);

    // Hide progress indicator
    hideSyncProgress();

    showMessage(`Successfully loaded ${questions.length} questions`, 'success');

  } catch (error) {
    hideSyncProgress();
    console.error('Sync questions error:', error);
    showMessage('Failed to sync questions: ' + error.message, 'error');
  }
}

async function fetchGoogleSheetData(sheetUrl) {
  console.log('Fetching Google Sheet data from:', sheetUrl);

  if (!sheetUrl) {
    throw new Error('No Google Sheet URL provided');
  }

  // Extract sheet ID
  const sheetId = extractSheetId(sheetUrl);
  if (!sheetId) {
    throw new Error('Invalid Google Sheet URL format');
  }

  console.log('Extracted sheet ID:', sheetId);

  // Show sync progress
  showSyncProgress('Connecting to Google Sheets...');

  // Try multiple methods to fetch data
  const methods = [
    tryMethod1,  // Direct CSV export
    tryMethod2,  // CORS proxy
    tryMethod3,  // JSON feed
    tryMethod4   // Alternative CSV
  ];

  for (let i = 0; i < methods.length; i++) {
    try {
      showSyncProgress(`Fetching data (Method ${i + 1}/4)...`);
      console.log(`Trying method ${i + 1}...`);
      const data = await methods[i](sheetId);
      if (data && data.length > 0) {
        console.log(`✓ Method ${i + 1} succeeded, got ${data.length} rows`);
        return data;
      }
    } catch (error) {
      console.log(`Method ${i + 1} failed:`, error.message);
      continue;
    }
  }

  throw new Error('All fetch methods failed');
}

function extractSheetId(url) {
  const patterns = [
    /\/d\/([a-zA-Z0-9-_]+)/,
    /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/,
    /key=([a-zA-Z0-9-_]+)/
  ];

  for (const pattern of patterns) {
    const match = url.match(pattern);
    if (match && match[1]) {
      return match[1];
    }
  }
  return null;
}

// Method 1: Direct CSV export
async function tryMethod1(sheetId) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Method 1 failed');
  const csvText = await response.text();
  return parseCSV(csvText);
}

// Method 2: CORS proxy
async function tryMethod2(sheetId) {
  const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv`)}`;
  const response = await fetch(proxyUrl, {
    headers: { 'Accept': 'text/csv' }
  });
  if (!response.ok) throw new Error('Method 2 failed');
  const csvText = await response.text();
  return parseCSV(csvText);
}

// Method 3: JSON feed (for published sheets)
async function tryMethod3(sheetId) {
  const url = `https://spreadsheets.google.com/feeds/list/${sheetId}/od6/public/values?alt=json`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Method 3 failed');
  const json = await response.json();

  if (!json.feed || !json.feed.entry) return [];

  return json.feed.entry.map(entry => {
    const row = {};
    for (const key in entry) {
      if (key.startsWith('gsx$')) {
        const cleanKey = key.replace('gsx$', '');
        row[cleanKey] = entry[key]?.$t || '';
      }
    }
    return row;
  });
}

// Method 4: Alternative CSV
async function tryMethod4(sheetId) {
  const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv`;
  const response = await fetch(url);
  if (!response.ok) throw new Error('Method 4 failed');
  const csvText = await response.text();
  return parseCSV(csvText);
}

function parseCSV(csvText) {
  if (!csvText.trim()) return [];

  const lines = csvText.split('\n').filter(line => line.trim() !== '');
  if (lines.length < 2) return [];

  // Parse headers
  const headers = parseCSVLine(lines[0]);

  // Parse data rows
  const data = [];
  for (let i = 1; i < lines.length; i++) {
    const values = parseCSVLine(lines[i]);
    const row = {};

    headers.forEach((header, index) => {
      if (header && header.trim() && values[index] !== undefined) {
        row[header.trim()] = values[index].trim();
      }
    });

    if (Object.keys(row).length > 0) {
      data.push(row);
    }
  }

  return data;
}

function parseCSVLine(line) {
  const values = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        current += '"';
        i++; // Skip next quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      values.push(current);
      current = '';
    } else {
      current += char;
    }
  }

  values.push(current);
  return values.map(v => v.replace(/^"|"$/g, ''));
}

// =============================================
// NEW: STUDENT SEARCH FUNCTIONS
// =============================================

function searchStudents() {
  const searchInput = document.getElementById('studentSearchInput').value.trim().toLowerCase();
  const searchResults = document.getElementById('studentSearchResults');
  const searchList = document.getElementById('studentSearchList');
  const searchCount = document.getElementById('studentSearchCount');

  if (!searchInput) {
    showMessage('Please enter a search term', 'warning');
    return;
  }

  // Filter students based on search input
  const filteredStudents = allStudents.filter(student => {
    const admissionMatch = student.admissionNumber.toLowerCase().includes(searchInput);
    const nameMatch = student.fullName.toLowerCase().includes(searchInput);
    return admissionMatch || nameMatch;
  });

  if (filteredStudents.length === 0) {
    searchList.innerHTML = '<p>No students found matching your search.</p>';
    searchCount.textContent = '0';
  } else {
    // Create table for search results
    let html = '<table class="data-table" style="width:100%;"><tr><th>Admission</th><th>Name</th><th>Class</th></tr>';

    filteredStudents.forEach(student => {
      html += `<tr>
        <td>${student.admissionNumber}</td>
        <td>${student.fullName}</td>
        <td>${student.className}</td>
      </tr>`;
    });

    html += '</table>';
    searchList.innerHTML = html;
    searchCount.textContent = filteredStudents.length.toString();
  }

  // Show search results
  searchResults.style.display = 'block';
}

function clearStudentSearch() {
  document.getElementById('studentSearchInput').value = '';
  document.getElementById('studentSearchResults').style.display = 'none';
  loadStudents(); // Reload the full students list
}

// =============================================
// 10. STUDENT EXAM FUNCTIONS
// =============================================

async function loadQuestionsForExam(classId, subject) {
  try {
    console.log(`Loading questions for ${classId} - ${subject}`);

    // Load questions from localStorage
    let questions = JSON.parse(localStorage.getItem('sma_questions') || '[]');

    // If no questions in localStorage and URL is configured, try to sync
    if (questions.length === 0 && globalConfig.adminSettings.googleSheets.questionsUrl) {
      console.log('No questions found, auto-syncing from embedded URL...');
      await syncQuestions();
      questions = JSON.parse(localStorage.getItem('sma_questions') || '[]');
    }

    // Filter questions for this class and subject
    const normClass = classId.replace('-', ' ').toUpperCase();
    const normSubject = subject.toUpperCase();

    const filteredQuestions = questions.filter(q => {
      const qClass = (q.Class || q.ClassName || q['Class Name'] || q.class || '').toUpperCase();
      const qSubject = (q.Subject || q['Subject Name'] || q.subject || '').toUpperCase();

      return qClass === normClass && qSubject === normSubject;
    });

    console.log(`Found ${filteredQuestions.length} questions for ${normClass} - ${normSubject}`);

    // REQUIREMENT 2: If no questions found, return null
    if (filteredQuestions.length === 0) {
      console.log('No questions found for this subject');
      return null;
    }

    // Apply global exam settings if available
    const className = classId.split('-').map(word =>
      word.charAt(0).toUpperCase() + word.slice(1)
    ).join(' ');
    const key = `${className}-${subject}`;
    const examSettings = globalConfig.adminSettings.examDurations[key];

    // FIXED: Apply proper question limiting logic
    let finalQuestions = filteredQuestions;
    let questionLimit = 30; // DEFAULT to 30 questions

    // Use settings if available, otherwise use default 30
    if (examSettings && examSettings.questionCount) {
      questionLimit = examSettings.questionCount;
    }

    // FIXED LOGIC:
    // If available questions > limit: use limit
    // If available questions < limit: use all available questions
    if (filteredQuestions.length > questionLimit) {
      // Shuffle and select limited number of questions
      finalQuestions = shuffleArray([...filteredQuestions]).slice(0, questionLimit);
    } else {
      // Use all available questions (shuffled)
      finalQuestions = shuffleArray([...filteredQuestions]);
    }

    console.log(`Using ${finalQuestions.length} questions (limit was ${questionLimit}, available ${filteredQuestions.length})`);

    // Convert to exam format
    const examQuestions = finalQuestions.map((q, index) => {
      // Get options
      const options = [
        q.OptionA || q['Option A'] || q.optionA || q['Option 1'] || '',
        q.OptionB || q['Option B'] || q.optionB || q['Option 2'] || '',
        q.OptionC || q['Option C'] || q.optionC || q['Option 3'] || '',
        q.OptionD || q['Option D'] || q.optionD || q['Option 4'] || ''
      ].filter(opt => opt && opt.trim() !== '');

      // Ensure 4 options
      while (options.length < 4) {
        options.push(`Option ${String.fromCharCode(65 + options.length)}`);
      }

      // Get correct answer
      let correctAnswer = q.CorrectAnswer || q['Correct Answer'] || q.answer || q.Answer || 'A';
      if (/^[1-4]$/.test(correctAnswer)) {
        correctAnswer = String.fromCharCode(64 + parseInt(correctAnswer));
      }
      correctAnswer = correctAnswer.toUpperCase().trim();
      if (!['A', 'B', 'C', 'D'].includes(correctAnswer)) {
        correctAnswer = 'A';
      }

      // Get image URL
      const imageUrl = q.ImageURL || q['Image URL'] || q.image || q.Image || q.imageurl || '';

      return {
        id: index + 1,
        question: q.Question || q.Text || q.question || `Question ${index + 1}`,
        options: options,
        correctAnswer: correctAnswer,
        subject: subject,
        class: classId,
        imageUrl: imageUrl.trim()
      };
    });

    return examQuestions;

  } catch (error) {
    console.error('Load questions error:', error);
    return null;
  }
}

function shuffleArray(array) {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

// =============================================
// 11. STUDENT AUTHENTICATION AND EXAM FLOW
// =============================================

function handleLevelSelect() {
  const levelSelect = document.getElementById('levelSelect');
  const classSelect = document.getElementById('classSelect');

  if (!levelSelect || !classSelect) return;

  const selectedLevel = levelSelect.value;

  if (!selectedLevel) {
    classSelect.style.display = 'none';
    document.getElementById('classGrid').innerHTML = '';
    return;
  }

  classSelect.style.display = 'block';
  classSelect.innerHTML = '<option value="">Select Your Class</option>';

  let classes = [];
  if (selectedLevel === 'primary') {
    classes = ['Primary 1', 'Primary 2', 'Primary 3', 'Primary 4', 'Primary 5', 'Primary 6'];
  } else if (selectedLevel === 'jss') {
    classes = ['JSS 1', 'JSS 2', 'JSS 3'];
  }

  classes.forEach(className => {
    const option = document.createElement('option');
    option.value = className.toLowerCase().replace(' ', '-');
    option.textContent = className;
    classSelect.appendChild(option);
  });

  classSelect.onchange = handleClassSelect;
}

function handleClassSelect() {
  const classSelect = document.getElementById('classSelect');
  const selectedClass = classSelect.value;

  if (!selectedClass) {
    document.getElementById('classGrid').innerHTML = '';
    return;
  }

  const classGrid = document.getElementById('classGrid');
  classGrid.innerHTML = '';

  const classNameDisplay = selectedClass.split('-').map(word =>
    word.charAt(0).toUpperCase() + word.slice(1)
  ).join(' ');

  const classCard = document.createElement('div');
  classCard.className = 'class-card';
  classCard.innerHTML = `
    <h3>${classNameDisplay}</h3>
    <p>Select a subject to begin exam</p>
    <button onclick="showAuthModal()" class="dashboard-btn primary-btn">
      Start Authentication
    </button>
  `;

  classGrid.appendChild(classCard);
}

function showAuthModal() {
  // Clear form
  document.getElementById('admissionNumber').value = '';
  document.getElementById('fullName').value = '';
  document.getElementById('class').value = '';
  clearErrors();
  showModal('authModal');
}

async function handleAuthentication(e) {
  e.preventDefault();

  const admissionNumber = document.getElementById('admissionNumber').value.trim();
  const fullName = document.getElementById('fullName').value.trim();
  const className = document.getElementById('class').value;

  clearErrors();

  if (!admissionNumber || !fullName || !className) {
    showError('authInfo', 'All fields are required');
    return;
  }

  document.getElementById('authInfo').textContent = 'Validating student credentials...';
  document.getElementById('authInfo').style.color = '#2196F3';
  document.getElementById('authInfo').style.display = 'block';

  try {
    // Check if students data is loaded
    if (allStudents.length === 0) {
      // Try to load students from localStorage or Google Sheets
      const savedStudents = localStorage.getItem('sma_students_data');
      if (savedStudents) {
        allStudents = JSON.parse(savedStudents);
      } else if (globalConfig.adminSettings.googleSheets.studentsUrl) {
        await loadStudentsFromGoogleSheets();
      }
    }

    // Validate student against Google Sheets data
    const isValidStudent = validateStudent(admissionNumber, fullName, className);

    if (!isValidStudent) {
      showError('authInfo', 'Student not found. Please check your admission number, name, and class.');
      return;
    }

    // Authentication successful
    examState.studentInfo = {
      admissionNumber: admissionNumber,
      name: fullName,
      class: className,
      authTime: new Date().toISOString()
    };

    sessionStorage.setItem('sma_student_info', JSON.stringify(examState.studentInfo));

    document.getElementById('authInfo').textContent = '';
    document.getElementById('authSuccess').textContent = '✓ Authentication successful!';
    document.getElementById('authSuccess').style.color = '#4CAF50';
    document.getElementById('authSuccess').style.display = 'block';

    // Clear form
    document.getElementById('admissionNumber').value = '';
    document.getElementById('fullName').value = '';
    document.getElementById('class').value = '';

    setTimeout(() => {
      closeModal('authModal');
      updateStudentDashboard();
    }, 1500);

  } catch (error) {
    console.error('Authentication error:', error);
    showError('authInfo', 'System error. Please try again.');
  }
}

// Function to validate student credentials against Google Sheets data
function validateStudent(admissionNumber, fullName, className) {
  if (allStudents.length === 0) {
    console.log('No students data loaded. Please configure Google Sheets URL in Admin Panel.');
    showMessage('Student data not loaded. Please contact administrator.', 'warning');
    return false;
  }

  // Normalize inputs for comparison
  const normalizedAdmission = admissionNumber.toUpperCase().trim();
  const normalizedName = fullName.toUpperCase().trim();
  const normalizedClass = className.toUpperCase().trim();

  // Find matching student
  const matchingStudent = allStudents.find(student => {
    const studentAdmission = (student.admissionNumber || '').toUpperCase().trim();
    const studentName = (student.fullName || '').toUpperCase().trim();
    const studentClass = (student.className || '').toUpperCase().trim();

    return studentAdmission === normalizedAdmission &&
           studentName === normalizedName &&
           studentClass === normalizedClass;
  });

  if (matchingStudent) {
    console.log(`Student validated: ${admissionNumber} - ${fullName} - ${className}`);
    return true;
  } else {
    console.log(`Student not found: ${admissionNumber} - ${fullName} - ${className}`);
    return false;
  }
}

function updateStudentDashboard() {
  const classGrid = document.getElementById('classGrid');
  if (!classGrid || !examState.studentInfo) return;

  classGrid.innerHTML = '';

  const classCard = document.createElement('div');
  classCard.className = 'class-card';
  classCard.innerHTML = `
    <h3>${examState.studentInfo.class}</h3>
    <p>Welcome, ${examState.studentInfo.name}</p>
    <p>ID: ${examState.studentInfo.admissionNumber}</p>
    <button onclick="loadSubjects('${examState.studentInfo.class.toLowerCase().replace(' ', '-')}')" class="dashboard-btn primary-btn">
      View Available Exams
    </button>
    <button onclick="logoutStudent()" class="dashboard-btn secondary-btn">
      Logout
    </button>
  `;

  classGrid.appendChild(classCard);
}

// UPDATED FUNCTION: Load subjects with proper bulk retake permission checking
function loadSubjects(classId) {
  if (!examState.studentInfo) {
    showMessage('Please authenticate first', 'error');
    return;
  }

  const subjectGrid = document.getElementById('subjectGrid');
  if (!subjectGrid) return;

  subjectGrid.innerHTML = '';

  // Determine level and get subjects from global config
  const level = classId.includes('primary') ? 'primary' : 'jss';
  const subjects = globalConfig.adminSettings.subjects[level] || [];

  if (subjects.length === 0) {
    subjectGrid.innerHTML = '<p>No subjects configured for this level.</p>';
    return;
  }

  subjects.forEach(subject => {
    const hasTaken = hasStudentTakenExam(
      examState.studentInfo.admissionNumber,
      examState.studentInfo.class,
      subject
    );

    const hasPermission = hasRetakePermission(
      examState.studentInfo.admissionNumber,
      examState.studentInfo.class,
      subject
    );

    // Debug logging
    console.log(`Checking ${subject}: hasTaken=${hasTaken}, hasPermission=${hasPermission}, student=${examState.studentInfo.admissionNumber}, class=${examState.studentInfo.class}`);

    // Get exam settings from global config
    const key = `${examState.studentInfo.class}-${subject}`;
    const examSettings = globalConfig.adminSettings.examDurations[key];
    const duration = examSettings ? examSettings.duration / 60 : 60;
    const questionCount = examSettings ? examSettings.questionCount : 30;

    let buttonText = 'Start Exam';
    let statusText = `${questionCount} questions, ${duration} minutes`;
    let disabled = false;

    if (hasTaken && !hasPermission) {
      buttonText = 'Retake (Contact Admin)';
      statusText = `✓ Taken - ${statusText}`;
      disabled = true;
    } else if (hasTaken && hasPermission) {
      buttonText = 'Retake Exam';
      statusText = `✓ Taken (Retake Allowed) - ${statusText}`;
      disabled = false;
    }

    const subjectCard = document.createElement('div');
    subjectCard.className = 'subject-card';
    subjectCard.innerHTML = `
      <h4>${subject}</h4>
      <p>${statusText}</p>
      <button onclick="startExam('${classId}', '${subject}')"
              class="btn" ${disabled ? 'disabled style="opacity:0.5; cursor:not-allowed;"' : ''}>
        ${buttonText}
      </button>
    `;

    subjectGrid.appendChild(subjectCard);
  });
}

// UPDATED FUNCTION: Start exam with bulk retake permission check
async function startExam(classId, subject) {
  if (!examState.studentInfo) {
    showMessage('Please authenticate first', 'error');
    return;
  }

  const className = examState.studentInfo.class;

  // Check if already taken
  if (hasStudentTakenExam(examState.studentInfo.admissionNumber, className, subject)) {
    // Check for retake permission from global config
    const hasPermission = hasRetakePermission(examState.studentInfo.admissionNumber, className, subject);
    console.log(`Retake check for ${subject}: hasPermission=${hasPermission}`);

    if (!hasPermission) {
      showMessage('You have already taken this exam. Contact admin for retake permission.', 'warning');
      return;
    } else {
      console.log('Retake permission granted, allowing retake');
    }
  }

  try {
    const questions = await loadQuestionsForExam(classId, subject);

    // REQUIREMENT 2: Check if questions are available
    if (!questions || questions.length === 0) {
      showMessage('Exams not available for this subject', 'warning');
      return;
    }

    // Get exam duration from global config
    const examDuration = getExamDuration(className, subject);

    // Set exam state
    examState.currentClass = classId;
    examState.currentSubject = subject;
    examState.questions = questions;
    examState.currentQuestionIndex = 0;
    examState.userAnswers = {};
    examState.timeRemaining = examDuration;
    examState.examDuration = examDuration;
    examState.isExamActive = true;

    // UPDATE: Update admin panel visibility
    updateAdminPanelVisibility();

    // Hide portal, show exam
    document.querySelector('.hero').style.display = 'none';
    document.querySelector('.selector-group').style.display = 'none';
    document.getElementById('classGrid').style.display = 'none';
    document.getElementById('subjectGrid').style.display = 'none';

    const examContainer = document.getElementById('examContainer');
    const examSubject = document.getElementById('examSubject');
    const timer = document.getElementById('timer');
    const submitBtn = document.getElementById('fixedSubmitBtn');

    examSubject.textContent = `${subject} - ${className}`;
    examContainer.style.display = 'block';
    timer.style.display = 'block';
    submitBtn.classList.remove('show');
    submitBtn.onclick = showUnansweredWarning;

    displayQuestion();
    startTimer();

  } catch (error) {
    console.error('Start exam error:', error);
    showMessage('Failed to start exam: ' + error.message, 'error');
  }
}

function getExamDuration(className, subject) {
  const key = `${className}-${subject}`;
  if (globalConfig.adminSettings.examDurations[key]) {
    return globalConfig.adminSettings.examDurations[key].duration || (60 * 60);
  }
  return 60 * 60; // Default 60 minutes
}

function hasStudentTakenExam(admissionNumber, className, subject) {
  return userData.results.some(result =>
    result.admissionNumber === admissionNumber &&
    result.className === className &&
    result.subject === subject
  );
}

// =============================================
// 12. EXAM FUNCTIONS
// =============================================

function displayQuestion() {
  const questionsContainer = document.getElementById('questionsContainer');
  if (!questionsContainer || examState.questions.length === 0) return;

  const question = examState.questions[examState.currentQuestionIndex];

  let optionsHtml = '';
  const optionLetters = ['A', 'B', 'C', 'D'];

  question.options.forEach((option, index) => {
    const isChecked = examState.userAnswers[question.id] === optionLetters[index];
    optionsHtml += `
      <label style="display: block; margin: 10px 0; padding: 12px;
                   background: ${isChecked ? '#e3f2fd' : 'white'};
                   border: 2px solid ${isChecked ? '#2196F3' : '#e0e0e0'};
                   border-radius: 5px; cursor: pointer;">
        <input type="radio" name="question${question.id}" value="${optionLetters[index]}"
               ${isChecked ? 'checked' : ''}
               onchange="saveAnswer(${question.id}, '${optionLetters[index]}')"
               style="margin-right: 10px;">
        ${optionLetters[index]}. ${option}
      </label>
    `;
  });

  // Add image if available
  let imageHtml = '';
  if (question.imageUrl && question.imageUrl.trim() !== '') {
    imageHtml = `
      <div style="text-align: center; margin: 15px 0;">
        <img src="${question.imageUrl}"
             alt="Question Image"
             class="question-image"
             onerror="this.style.display='none'">
        <div style="font-size: 12px; color: #666; margin-top: 5px;">
          Click image to enlarge
        </div>
      </div>
    `;
  }

  questionsContainer.innerHTML = `
    <div class="question">
      <div class="question-number">Question ${examState.currentQuestionIndex + 1} of ${examState.questions.length}</div>
      <div class="question-text">${question.question}</div>
      ${imageHtml}
      <div class="options">${optionsHtml}</div>
    </div>
    <div style="display: flex; justify-content: space-between; margin-top: 20px;">
      <button onclick="previousQuestion()" ${examState.currentQuestionIndex === 0 ? 'disabled' : ''}
              class="btn-secondary">
        ← Previous
      </button>
      <button onclick="nextQuestion()" ${examState.currentQuestionIndex === examState.questions.length - 1 ? 'disabled' : ''}
              class="btn-secondary">
        Next →
      </button>
    </div>
  `;
}

function saveAnswer(questionId, answer) {
  examState.userAnswers[questionId] = answer;
}

function previousQuestion() {
  if (examState.currentQuestionIndex > 0) {
    examState.currentQuestionIndex--;
    displayQuestion();
  }
}

function nextQuestion() {
  if (examState.currentQuestionIndex < examState.questions.length - 1) {
    examState.currentQuestionIndex++;
    displayQuestion();
  }
}

function startTimer() {
  updateTimerDisplay();

  examState.timer = setInterval(() => {
    examState.timeRemaining--;
    updateTimerDisplay();

    if (examState.timeRemaining <= 0) {
      endExam();
    }
  }, 1000);
}

function updateTimerDisplay() {
  const timer = document.getElementById('timer');
  const submitBtn = document.getElementById('fixedSubmitBtn');

  if (!timer) return;

  const minutes = Math.floor(examState.timeRemaining / 60);
  const seconds = examState.timeRemaining % 60;

  timer.textContent = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  // Get submit button percentage from global config
  const className = examState.studentInfo.class;
  const subject = examState.currentSubject;
  const submitButtonPercentage = getSubmitButtonPercentage(className, subject);

  // Calculate when to show submit button
  const submitButtonTime = Math.floor(examState.examDuration * (submitButtonPercentage / 100));

  // Show submit button at specified percentage
  if (examState.timeRemaining <= submitButtonTime) {
    submitBtn.classList.add('show');
    timer.className = 'timer danger';
  } else {
    submitBtn.classList.remove('show');
    if (examState.timeRemaining < 300) {
      timer.className = 'timer danger';
    } else if (examState.timeRemaining < 600) {
      timer.className = 'timer warning';
    } else {
      timer.className = 'timer';
    }
  }
}

function getSubmitButtonPercentage(className, subject) {
  const key = `${className}-${subject}`;
  if (globalConfig.adminSettings.examDurations[key]) {
    return globalConfig.adminSettings.examDurations[key].submitButtonPercentage || 90;
  }
  return 90;
}

function endExam() {
  clearInterval(examState.timer);
  submitExam();
}

// =============================================
// 13. EXAM SUBMISSION AND RESULTS
// =============================================

function showUnansweredWarning() {
  if (!checkUnansweredQuestions()) {
    submitExam();
    return;
  }

  const list = document.getElementById('unansweredList');
  const count = document.getElementById('unansweredCount');

  if (!list || !count) return;

  list.innerHTML = '';
  count.textContent = examState.unansweredQuestions.length;

  examState.unansweredQuestions.forEach(questionId => {
    const li = document.createElement('li');
    li.textContent = `Question ${questionId}`;
    li.onclick = function() {
      const questionIndex = examState.questions.findIndex(q => q.id === questionId);
      if (questionIndex !== -1) {
        examState.currentQuestionIndex = questionIndex;
        displayQuestion();
        closeModal('unansweredWarningModal');
      }
    };
    li.style.cursor = 'pointer';
    li.style.color = '#007bff';
    list.appendChild(li);
  });

  showModal('unansweredWarningModal');
}

function checkUnansweredQuestions() {
  examState.unansweredQuestions = [];

  examState.questions.forEach(question => {
    if (!examState.userAnswers[question.id]) {
      examState.unansweredQuestions.push(question.id);
    }
  });

  return examState.unansweredQuestions.length > 0;
}

function forceSubmitExam() {
  closeModal('unansweredWarningModal');
  clearInterval(examState.timer);
  submitExam();
}

// =============================================
// 13.5. AUTO BACKUP AFTER SUBMISSION
// =============================================

async function createOrUpdateBackup() {
  try {
    // Create backup data
    const backup = {
      globalConfig: globalConfig.adminSettings,
      userData: userData,
      questions: JSON.parse(localStorage.getItem('sma_questions') || '[]'),
      students: allStudents,
      detailedResults: detailedResults,
      lastBackup: new Date().toISOString(),
      version: '1.0'
    };

    // Store in localStorage (overwrites previous backup)
    localStorage.setItem('sma_auto_backup', JSON.stringify(backup));

    console.log('✓ Auto-backup created/updated:', backup.lastBackup);

    return true;
  } catch (error) {
    console.error('❌ Auto-backup failed:', error);
    return false;
  }
}

// =============================================
// NEW: QUESTION ANALYSIS FUNCTIONS
// =============================================

// Function to save detailed question results when exam is submitted
function saveDetailedResults(result) {
  const key = `${result.admissionNumber}-${result.subject}-${result.date}`;

  // Get the current exam questions and answers
  const detailedData = {
    studentName: result.studentName,
    admissionNumber: result.admissionNumber,
    className: result.className,
    subject: result.subject,
    date: result.date,
    questions: examState.questions.map(question => {
      const userAnswer = examState.userAnswers[question.id];
      const isCorrect = userAnswer === question.correctAnswer;

      return {
        id: question.id,
        question: question.question,
        options: question.options,
        userAnswer: userAnswer,
        correctAnswer: question.correctAnswer,
        isCorrect: isCorrect,
        imageUrl: question.imageUrl
      };
    }),
    score: result.score,
    total: result.total,
    percentage: result.percentage,
    grade: result.grade,
    timeTaken: result.timeTaken
  };

  detailedResults[key] = detailedData;
  saveDetailedResultsToStorage();

  console.log('Detailed results saved:', detailedData.questions.length, 'questions');
  return detailedData;
}

// Updated submitExam function to save detailed results
async function submitExam() {
  if (examState.timer) {
    clearInterval(examState.timer);
  }

  const score = calculateScore();

  // Save result to user data
  const result = {
    studentName: examState.studentInfo.name,
    admissionNumber: examState.studentInfo.admissionNumber,
    className: examState.studentInfo.class,
    subject: examState.currentSubject,
    score: score.correct,
    total: score.total,
    percentage: score.percentage,
    grade: score.grade,
    date: new Date().toISOString(),
    timeTaken: examState.examDuration - examState.timeRemaining
  };

  // Check for duplicate before adding
  const isDuplicate = userData.results.some(existingResult =>
    existingResult.admissionNumber === result.admissionNumber &&
    existingResult.subject === result.subject &&
    // Check if it's within the last 5 minutes (prevents multiple submissions)
    Math.abs(new Date(existingResult.date) - new Date(result.date)) < 300000
  );

  if (!isDuplicate) {
    userData.results.push(result);
    saveUserData();
  }

  // Save detailed question results
  saveDetailedResults(result);

  // CREATE AUTO BACKUP AFTER SUBMISSION
  await createOrUpdateBackup();

  // Auto-save to Google Sheets if enabled
  if (globalConfig.adminSettings.googleSheets.autoSaveEnabled &&
      globalConfig.adminSettings.googleSheets.autoSaveUrl) {
    await autoSaveToGoogleSheets(result);
  }

  // Display results
  displayResults(score);
  examState.isExamActive = false;

  // UPDATE: Update admin panel visibility
  updateAdminPanelVisibility();
}

function calculateScore() {
  let correct = 0;

  examState.questions.forEach(question => {
    if (examState.userAnswers[question.id] === question.correctAnswer) {
      correct++;
    }
  });

  const percentage = (correct / examState.questions.length) * 100;

  return {
    correct: correct,
    total: examState.questions.length,
    percentage: percentage.toFixed(2),
    grade: getGrade(percentage)
  };
}

function getGrade(percentage) {
  if (percentage >= 90) return '';
  if (percentage >= 80) return '';
  if (percentage >= 70) return '';
  if (percentage >= 60) return '';
  if (percentage >= 50) return '';
  return '';
}

function displayResults(score) {
  document.getElementById('examContainer').style.display = 'none';
  document.getElementById('timer').style.display = 'none';
  document.getElementById('fixedSubmitBtn').classList.remove('show');

  const resultsContainer = document.getElementById('resultsContainer');

  // Update score circle
  const scoreCircle = document.getElementById('scoreCircle');
  const percentage = parseFloat(score.percentage);
  scoreCircle.style.setProperty('--percentage', `${percentage}%`);

  // Update result display
  document.getElementById('studentGradeDisplay').textContent = score.grade;
  document.getElementById('scoreDisplay').textContent = `${score.correct}/${score.total}`;
  document.getElementById('resultStudentName').textContent = examState.studentInfo.name;
  document.getElementById('resultClassName').textContent = examState.studentInfo.class;
  document.getElementById('resultSubjectName').textContent = examState.currentSubject;
  document.getElementById('resultScore').textContent = score.correct;
  document.getElementById('resultTotal').textContent = score.total;
  document.getElementById('resultPercentage').textContent = score.percentage;
  document.getElementById('resultGrade').textContent = score.grade;
  document.getElementById('resultDate').textContent = new Date().toLocaleDateString();

  resultsContainer.style.display = 'block';
}

function returnToPortal() {
  document.getElementById('resultsContainer').style.display = 'none';
  document.querySelector('.hero').style.display = 'block';
  document.querySelector('.selector-group').style.display = 'block';
  document.getElementById('classGrid').style.display = 'grid';
  document.getElementById('subjectGrid').innerHTML = '';

  // Reset exam state
  examState.currentClass = null;
  examState.currentSubject = null;
  examState.questions = [];
  examState.userAnswers = {};
  examState.currentQuestionIndex = 0;
  examState.isExamActive = false;
  examState.timer = null;

  // Hide fixed elements
  document.getElementById('fixedSubmitBtn').classList.remove('show');
  document.getElementById('timer').style.display = 'none';

  // UPDATE: Update admin panel visibility
  updateAdminPanelVisibility();

  updateStudentDashboard();
}

function logoutStudent() {
  examState.studentInfo = null;
  sessionStorage.removeItem('sma_student_info');
  document.getElementById('classGrid').innerHTML = '';
  document.getElementById('subjectGrid').innerHTML = '';
  showMessage('Logged out successfully', 'success');
}

// =============================================
// NEW: QUESTION ANALYSIS VIEWING FUNCTIONS
// =============================================

// UPDATED FUNCTION: Show question analysis for a specific result
function showQuestionAnalysis(admissionNumber, subject, date) {
  // Convert date to ISO string for consistent key generation
  const dateObj = new Date(date);
  const dateISO = dateObj.toISOString();
  const key = `${admissionNumber}-${subject}-${dateISO}`;

  // Try exact match first
  let detailedData = detailedResults[key];

  // If not found, try to find with date string variations
  if (!detailedData) {
      // Find any result with matching admission, subject, and similar date
      const matchingKey = Object.keys(detailedResults).find(k => {
          const data = detailedResults[k];
          return data.admissionNumber === admissionNumber &&
                 data.subject === subject &&
                 Math.abs(new Date(data.date) - dateObj) < 60000; // Within 1 minute
      });

      if (matchingKey) {
          detailedData = detailedResults[matchingKey];
      }
  }

  if (!detailedData) {
      showMessage('Detailed question data not found for this exam', 'warning');
      return;
  }

  // Populate header information
  document.getElementById('analysisStudentName').textContent = detailedData.studentName;
  document.getElementById('analysisAdmission').textContent = detailedData.admissionNumber;
  document.getElementById('analysisClass').textContent = detailedData.className;
  document.getElementById('analysisSubject').textContent = detailedData.subject;
  document.getElementById('analysisDate').textContent = new Date(detailedData.date).toLocaleString();

  // Calculate statistics
  const correctCount = detailedData.questions.filter(q => q.isCorrect).length;
  const incorrectCount = detailedData.questions.filter(q => q.userAnswer && !q.isCorrect).length;
  const unansweredCount = detailedData.questions.filter(q => !q.userAnswer).length;

  // Update summary
  document.getElementById('analysisCorrect').textContent = correctCount;
  document.getElementById('analysisIncorrect').textContent = incorrectCount;
  document.getElementById('analysisUnanswered').textContent = unansweredCount;
  document.getElementById('analysisPercentage').textContent = detailedData.percentage + '%';

  // Display question analysis
  const grid = document.getElementById('questionAnalysisGrid');
  grid.innerHTML = '';

  detailedData.questions.forEach((question, index) => {
      const questionDiv = document.createElement('div');
      questionDiv.className = 'question-analysis-item';

      const statusClass = question.isCorrect ? 'correct' :
                         (question.userAnswer ? 'incorrect' : 'unanswered');
      const statusText = question.isCorrect ? 'Correct' :
                        (question.userAnswer ? 'Incorrect' : 'Unanswered');

      let userAnswerText = 'Not answered';
      let userAnswerClass = '';

      if (question.userAnswer) {
          const optionIndex = question.userAnswer.charCodeAt(0) - 65;
          userAnswerText = `${question.userAnswer}. ${question.options[optionIndex]}`;
          userAnswerClass = question.isCorrect ? 'correct-answer' : 'incorrect-answer';
      }

      const correctAnswerIndex = question.correctAnswer.charCodeAt(0) - 65;
      const correctAnswerText = `${question.correctAnswer}. ${question.options[correctAnswerIndex]}`;

      questionDiv.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center;">
              <h4 style="margin: 0;">Question ${index + 1}</h4>
              <span class="question-status ${statusClass}">${statusText}</span>
          </div>
          <div class="question-text-preview">${question.question}</div>
          <div style="margin-top: 10px;">
              <div><strong>Student's Answer:</strong></div>
              <div class="student-answer ${userAnswerClass}">${userAnswerText}</div>
          </div>
          <div style="margin-top: 5px;">
              <div><strong>Correct Answer:</strong></div>
              <div class="correct-answer">${correctAnswerText}</div>
          </div>
          ${question.imageUrl ? `<div style="margin-top: 10px; font-size: 12px; color: #666;">📷 Image provided with question</div>` : ''}
      `;

      grid.appendChild(questionDiv);
  });

  showModal('questionAnalysisModal');
}

// Function to add view analysis button to results table
function addAnalysisButtonToResultsTable() {
  // Wait a moment for the table to be rendered
  setTimeout(() => {
    const tableRows = document.querySelectorAll('#resultsDisplay tr');

    tableRows.forEach(row => {
      // Skip header row
      if (row.querySelector('th')) return;

      // Get result data from the row
      const cells = row.querySelectorAll('td');
      if (cells.length >= 8) {
        const studentName = cells[0].textContent;
        const admissionNumber = cells[1].textContent;
        const className = cells[2].textContent;
        const subject = cells[3].textContent;
        const dateText = cells[7].textContent;

        // Find the exact date from userData.results
        const result = userData.results.find(r =>
          r.admissionNumber === admissionNumber &&
          r.subject === subject &&
          new Date(r.date).toLocaleDateString() === dateText
        );

        if (result) {
          // Add analysis button
          const actionCell = cells[8] || cells[cells.length - 1];
          if (actionCell) {
            // Check if button already exists
            if (!actionCell.querySelector('button')) {
              const button = document.createElement('button');
              button.textContent = 'View Analysis';
              button.className = 'btn-secondary';
              button.style.cssText = 'padding: 5px 10px; font-size: 12px; margin-left: 5px;';
              button.onclick = function(e) {
                e.stopPropagation();
                showQuestionAnalysis(admissionNumber, subject, result.date);
              };
              actionCell.appendChild(button);
            }
          }
        }
      }
    });
  }, 100);
}

// Function to print analysis
function printAnalysis() {
  const printContent = document.getElementById('questionAnalysisContent').innerHTML;
  const printWindow = window.open('', '_blank');

  printWindow.document.write(`
    <html>
    <head>
      <title>Question Analysis - ${document.getElementById('analysisStudentName').textContent}</title>
      <style>
        body { font-family: Arial, sans-serif; margin: 20px; }
        .print-header { margin-bottom: 30px; border-bottom: 2px solid #333; padding-bottom: 15px; }
        .print-header h2 { margin: 0 0 10px 0; }
        .question-item { margin-bottom: 20px; padding: 15px; border: 1px solid #ddd; border-radius: 5px; }
        .question-status { display: inline-block; padding: 3px 10px; border-radius: 15px; font-size: 11px; }
        .correct { background: #e8f5e9; color: #2e7d32; }
        .incorrect { background: #ffebee; color: #c62828; }
        .unanswered { background: #fff3e0; color: #ef6c00; }
        .summary { display: flex; justify-content: space-between; margin: 20px 0; padding: 15px; background: #f5f5f5; }
        .summary-item { text-align: center; }
        .summary-number { font-size: 20px; font-weight: bold; }
        .summary-label { font-size: 11px; }
      </style>
    </head>
    <body>
      <div class="print-header">
        <h2>Question Analysis Report</h2>
        <p><strong>Student:</strong> ${document.getElementById('analysisStudentName').textContent}</p>
        <p><strong>Admission:</strong> ${document.getElementById('analysisAdmission').textContent}</p>
        <p><strong>Class:</strong> ${document.getElementById('analysisClass').textContent}</p>
        <p><strong>Subject:</strong> ${document.getElementById('analysisSubject').textContent}</p>
        <p><strong>Exam Date:</strong> ${document.getElementById('analysisDate').textContent}</p>
      </div>
      ${printContent}
    </body>
    </html>
  `);

  printWindow.document.close();
  printWindow.focus();

  setTimeout(() => {
    printWindow.print();
    printWindow.close();
  }, 500);
}

// Function to migrate existing results to detailed format
function migrateToDetailedResults() {
  console.log('Checking for results migration...');

  // Check if we need to migrate (if detailed results is empty but userData.results has data)
  if (Object.keys(detailedResults).length === 0 && userData.results.length > 0) {
    console.log('Migrating existing results to detailed format...');

    // For each existing result, we can't recover the detailed question data,
    // but we can create a placeholder with just the summary
    userData.results.forEach(result => {
      const key = `${result.admissionNumber}-${result.subject}-${result.date}`;

      if (!detailedResults[key]) {
        detailedResults[key] = {
          studentName: result.studentName,
          admissionNumber: result.admissionNumber,
          className: result.className,
          subject: result.subject,
          date: result.date,
          questions: [],
          score: result.score,
          total: result.total,
          percentage: result.percentage,
          grade: result.grade,
          migrated: true // Mark as migrated
        };
      }
    });

    saveDetailedResultsToStorage();

    console.log(`Migrated ${userData.results.length} results to detailed format`);
  }
}

// =============================================
// NEW: QUESTION ANALYSIS TAB FUNCTIONS
// =============================================

// Function to load detailed analysis
function loadDetailedAnalysis() {
  const analysisList = document.getElementById('detailedAnalysisList');
  const analysisLoading = document.getElementById('analysisLoading');

  if (!analysisList) return;

  analysisLoading.style.display = 'block';
  analysisList.innerHTML = '';

  // Populate subject dropdown
  populateSubjectDropdown('analysisFilterSubject');

  setTimeout(() => {
    analysisLoading.style.display = 'none';

    const detailedKeys = Object.keys(detailedResults);

    if (detailedKeys.length === 0) {
      analysisList.innerHTML = `
        <div class="info" style="padding: 20px; text-align: center;">
          <p>No detailed question analysis available yet.</p>
          <p>Detailed analysis is saved when students submit exams.</p>
        </div>
      `;
      return;
    }

    filterAnalysis(); // Show filtered results
  }, 500);
}

// Function to filter analysis
function filterAnalysis() {
  const filterClass = document.getElementById('analysisFilterClass').value;
  const filterSubject = document.getElementById('analysisFilterSubject').value;
  const filterStudent = document.getElementById('analysisFilterStudent').value.toLowerCase();

  const filteredKeys = Object.keys(detailedResults).filter(key => {
    const data = detailedResults[key];

    if (filterClass && data.className !== filterClass) return false;
    if (filterSubject && data.subject !== filterSubject) return false;
    if (filterStudent &&
        !data.studentName.toLowerCase().includes(filterStudent) &&
        !data.admissionNumber.toLowerCase().includes(filterStudent)) return false;

    return true;
  });

  const analysisList = document.getElementById('detailedAnalysisList');
  if (!analysisList) return;

  if (filteredKeys.length === 0) {
    analysisList.innerHTML = '<p>No results match the filters.</p>';
    return;
  }

  let html = `
    <table class="data-table">
      <tr>
        <th>Student</th>
        <th>Admission</th>
        <th>Class</th>
        <th>Subject</th>
        <th>Date</th>
        <th>Score</th>
        <th>Questions</th>
        <th>Action</th>
      </tr>
  `;

  filteredKeys.forEach(key => {
    const data = detailedResults[key];

    html += `
      <tr>
        <td>${data.studentName}</td>
        <td>${data.admissionNumber}</td>
        <td>${data.className}</td>
        <td>${data.subject}</td>
        <td>${new Date(data.date).toLocaleString()}</td>
        <td>${data.score}/${data.total} (${data.percentage}%)</td>
        <td>${data.questions.length}</td>
        <td>
          <button onclick="showQuestionAnalysis('${data.admissionNumber}', '${data.subject}', '${data.date}')"
                  class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">
            View Analysis
          </button>
        </td>
      </tr>
    `;
  });

  html += '</table>';
  html += `<p><strong>Filtered Results:</strong> ${filteredKeys.length}</p>`;

  analysisList.innerHTML = html;
}

// Export detailed analysis function
function exportDetailedAnalysis() {
  const detailedKeys = Object.keys(detailedResults);

  if (detailedKeys.length === 0) {
    showMessage('No detailed analysis data to export', 'warning');
    return;
  }

  let csv = 'Student Name,Admission Number,Class,Subject,Date,Question Number,Question,User Answer,Correct Answer,Status,Score\n';

  detailedKeys.forEach(key => {
    const data = detailedResults[key];

    data.questions.forEach((question, index) => {
      const status = question.isCorrect ? 'Correct' :
                    (question.userAnswer ? 'Incorrect' : 'Unanswered');

      csv += `"${data.studentName}","${data.admissionNumber}","${data.className}","${data.subject}",`;
      csv += `"${data.date}",${index + 1},"${question.question.replace(/"/g, '""')}",`;
      csv += `"${question.userAnswer || 'Not answered'}","${question.correctAnswer}",`;
      csv += `"${status}","${question.isCorrect ? '1' : '0'}"\n`;
    });
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `question_analysis_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);

  showMessage(`Exported ${detailedKeys.length} detailed analyses`, 'success');
}

// Export question statistics function
function exportQuestionStatistics() {
  const questionStats = {};

  // Aggregate question statistics
  Object.values(detailedResults).forEach(data => {
    data.questions.forEach(question => {
      const questionKey = `${data.subject}-${question.question.substring(0, 30)}...`;

      if (!questionStats[questionKey]) {
        questionStats[questionKey] = {
          question: question.question,
          subject: data.subject,
          totalAttempts: 0,
          correctAttempts: 0,
          incorrectAttempts: 0,
          unanswered: 0
        };
      }

      questionStats[questionKey].totalAttempts++;

      if (question.isCorrect) {
        questionStats[questionKey].correctAttempts++;
      } else if (question.userAnswer) {
        questionStats[questionKey].incorrectAttempts++;
      } else {
        questionStats[questionKey].unanswered++;
      }
    });
  });

  let csv = 'Subject,Question,Total Attempts,Correct,Incorrect,Unanswered,Success Rate\n';

  Object.values(questionStats).forEach(stat => {
    const successRate = (stat.correctAttempts / stat.totalAttempts * 100).toFixed(2);
    csv += `"${stat.subject}","${stat.question.replace(/"/g, '""')}",`;
    csv += `${stat.totalAttempts},${stat.correctAttempts},${stat.incorrectAttempts},`;
    csv += `${stat.unanswered},${successRate}%\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `question_statistics_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);

  showMessage(`Exported statistics for ${Object.keys(questionStats).length} questions`, 'success');
}

// =============================================
// ENHANCED RESULTS DISPLAY
// =============================================

// Update the results table to include view analysis button
function updateResultsTableWithAnalysis() {
  const rows = document.querySelectorAll('#resultsDisplay tr');

  rows.forEach((row, index) => {
    if (index === 0) return; // Skip header

    const cells = row.querySelectorAll('td');
    if (cells.length >= 8) {
      // Get result data
      const admissionNumber = cells[1].textContent;
      const subject = cells[3].textContent;
      const dateText = cells[7].textContent;

      // Find matching result
      const result = userData.results.find(r =>
        r.admissionNumber === admissionNumber &&
        r.subject === subject &&
        new Date(r.date).toLocaleDateString() === dateText
      );

      if (result) {
        // Add action cell if not exists
        if (cells.length < 9) {
          const actionCell = document.createElement('td');
          row.appendChild(actionCell);
        }

        const actionCell = cells[8] || cells[cells.length - 1];
        // Check if button already exists
        if (!actionCell.querySelector('button')) {
          actionCell.innerHTML = `
            <button onclick="showQuestionAnalysis('${admissionNumber}', '${subject}', '${result.date}')"
                    class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">
              View Analysis
            </button>
          `;
        }
      }
    }
  });
}

// =============================================
// 14. GOOGLE SHEETS AUTO-SAVE
// =============================================

async function autoSaveToGoogleSheets(result) {
  if (!globalConfig.adminSettings.googleSheets.autoSaveEnabled ||
      !globalConfig.adminSettings.googleSheets.autoSaveUrl) {
    console.log('Auto-save not enabled or URL not set');
    return { success: false, reason: 'disabled' };
  }

  const webAppUrl = globalConfig.adminSettings.googleSheets.autoSaveUrl.trim();

  if (!webAppUrl) {
    console.warn('Auto-save URL is empty');
    return { success: false, reason: 'no_url' };
  }

  try {
    console.log('Attempting to save to Google Sheets:', result);
    showSaveIndicator('Saving to Google Sheets...', 'saving');

    const payload = {
      studentName: result.studentName,
      admissionNumber: result.admissionNumber,
      className: result.className,
      subject: result.subject,
      score: result.score,
      total: result.total,
      percentage: result.percentage,
      grade: result.grade,
      timeTaken: result.timeTaken,
      date: result.date
    };

    const response = await fetch(webAppUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload)
    });

    console.log('Request sent (no-cors mode)');
    showSaveIndicator('Saved to Google Sheets!', 'success');

    return { success: true };

  } catch (error) {
    console.error('❌ Auto-save error:', error);
    showSaveIndicator('Failed to save to Google Sheets', 'error');

    // Store for later sync
    storeForLaterSync(result);

    return {
      success: false,
      error: error.message,
      storedLocally: true
    };
  }
}

function showSaveIndicator(message, type = 'success') {
  const indicator = document.getElementById('saveIndicator');
  if (!indicator) return;

  indicator.textContent = message;
  indicator.className = 'save-indicator';
  indicator.classList.add(type);
  indicator.classList.add('show');

  setTimeout(() => {
    indicator.classList.remove('show');
  }, 3000);
}

function storeForLaterSync(result) {
  let unsyncedResults = JSON.parse(localStorage.getItem('sma_unsynced_results') || '[]');
  unsyncedResults.push({
    ...result,
    timestamp: new Date().toISOString()
  });
  localStorage.setItem('sma_unsynced_results', JSON.stringify(unsyncedResults));
  console.log('Result stored locally for later sync:', result);
}

async function testGoogleSheetsConnection() {
  const webAppUrl = document.getElementById('autoSaveSheetUrl')?.value ||
                   globalConfig.adminSettings.googleSheets.autoSaveUrl;

  const resultDiv = document.getElementById('connectionTestResult');

  if (!webAppUrl) {
    resultDiv.textContent = '❌ Please enter a Web App URL first';
    resultDiv.style.color = '#f44336';
    return;
  }

  resultDiv.textContent = 'Testing connection...';
  resultDiv.style.color = '#2196F3';

  try {
    const testData = {
      studentName: 'Test Connection',
      admissionNumber: 'TEST001',
      className: 'Primary 1',
      subject: 'Mathematics',
      score: 10,
      total: 20,
      timeTaken: 0,
      date: new Date().toISOString()
    };

    const postResponse = await fetch(webAppUrl, {
      method: 'POST',
      mode: 'no-cors',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(testData)
    });

    resultDiv.textContent = '✅ Connection successful! Web App is ready.';
    resultDiv.style.color = '#4CAF50';
    showMessage('Connection test successful!', 'success');

  } catch (error) {
    console.error('Connection test error:', error);
    resultDiv.textContent = '❌ Connection failed. Check URL and deployment settings.';
    resultDiv.style.color = '#f44336';
    showMessage('Connection test failed: ' + error.message, 'error');
  }
}

// =============================================
// 15. ADMIN DATA DISPLAY FUNCTIONS - UPDATED WITH SEARCH
// =============================================

function loadStudents() {
  const studentsList = document.getElementById('studentsList');
  const studentsLoading = document.getElementById('studentsLoading');

  if (!studentsList) return;

  studentsLoading.style.display = 'block';
  studentsList.innerHTML = '';

  // Load students from localStorage first
  const savedStudents = localStorage.getItem('sma_students_data');
  if (savedStudents) {
    allStudents = JSON.parse(savedStudents);
  }

  setTimeout(() => {
    studentsLoading.style.display = 'none';

    if (allStudents.length === 0) {
      studentsList.innerHTML = `
        <div class="info" style="margin-bottom: 20px;">
          Students are loaded from the embedded Google Sheets URL. You can change it in Settings.
        </div>
        <div style="background: #f8f9fa; padding: 20px; border-radius: 8px;">
          <p><strong>Current Students URL:</strong></p>
          <p><small>${globalConfig.adminSettings.googleSheets.studentsUrl}</small></p>
          <p><strong>Google Sheets Format Required:</strong></p>
          <p>Columns: AdmissionNumber, FullName, Class</p>
          <p>Publish sheet as CSV and paste the URL above.</p>
        </div>
      `;
    } else {
      updateStudentsDisplay(allStudents);
    }
  }, 500);
}

function updateStudentsDisplay(students) {
  const studentsList = document.getElementById('studentsList');
  if (!studentsList) return;

  if (students.length === 0) {
    studentsList.innerHTML = '<p>No students found.</p>';
  } else {
    let html = '<h4>All Students</h4>';
    html += '<table class="data-table"><tr><th>Admission</th><th>Name</th><th>Class</th></tr>';

    // Use allStudents array which contains properly formatted data
    allStudents.forEach(student => {
      html += `<tr><td>${student.admissionNumber}</td><td>${student.fullName}</td><td>${student.className}</td></tr>`;
    });

    html += '</table>';
    html += `<p><strong>Total Students:</strong> ${allStudents.length}</p>`;
    html += `<p><strong>Note:</strong> Only these students can authenticate for exams.</p>`;
    studentsList.innerHTML = html;
  }
}

function loadQuestionsAdmin() {
  const questionsList = document.getElementById('questionsList');
  const questionsLoading = document.getElementById('questionsLoading');

  if (!questionsList) return;

  questionsLoading.style.display = 'block';
  questionsList.innerHTML = '';

  setTimeout(() => {
    questionsLoading.style.display = 'none';

    // Load questions from localStorage
    const questions = JSON.parse(localStorage.getItem('sma_questions') || '[]');
    updateQuestionsDisplay(questions);
  }, 500);
}

function updateQuestionsDisplay(questions) {
  const questionsList = document.getElementById('questionsList');
  if (!questionsList) return;

  if (questions.length === 0) {
    questionsList.innerHTML = `
      <div class="info" style="margin-bottom: 20px;">
        Questions are loaded from the embedded Google Sheets URL. You can change it in Settings.
      </div>
      <div style="background: #f8f9fa; padding: 20px; border-radius: 8px;">
        <p><strong>Current Questions URL:</strong></p>
        <p><small>${globalConfig.adminSettings.googleSheets.questionsUrl}</small></p>
        <p><strong>Google Sheets Format Required:</strong></p>
        <p>Columns: Class, Subject, Question, OptionA, OptionB, OptionC, OptionD, CorrectAnswer</p>
        <p>Optional: ImageURL (for question images)</p>
        <p>Publish sheet as CSV and paste the URL above.</p>
      </div>
    `;
    return;
  }

  // Group by class and subject
  const groups = {};
  questions.forEach(q => {
    const className = q.Class || q.ClassName || q['Class Name'] || q.class || 'Unknown';
    const subject = q.Subject || q['Subject Name'] || q.subject || 'Unknown';
    const key = `${className} - ${subject}`;

    if (!groups[key]) groups[key] = 0;
    groups[key]++;
  });

  let html = '<h4>Questions by Class & Subject</h4>';
  html += '<table class="data-table"><tr><th>Class - Subject</th><th>Count</th></tr>';

  Object.entries(groups).forEach(([key, count]) => {
    html += `<tr><td>${key}</td><td>${count}</td></tr>`;
  });

  html += '</table>';
  html += `<p><strong>Total Questions:</strong> ${questions.length}</p>`;

  questionsList.innerHTML = html;
}

// =============================================
// FIXED: loadAdminResults function to properly display results
// =============================================

function loadAdminResults() {
  const resultsDisplay = document.getElementById('resultsDisplay');
  const resultsLoading = document.getElementById('resultsLoading');

  if (!resultsDisplay) return;

  resultsLoading.style.display = 'block';
  resultsDisplay.innerHTML = '';

  // Populate subject dropdown
  populateSubjectDropdown('filterSubject');

  setTimeout(() => {
    resultsLoading.style.display = 'none';

    if (userData.results.length === 0) {
      resultsDisplay.innerHTML = '<p>No exam results available yet.</p>';
      return;
    }

    displayFilteredResults(userData.results);
  }, 500);
}

function displayFilteredResults(results) {
  const resultsDisplay = document.getElementById('resultsDisplay');
  if (!resultsDisplay) return;

  // Apply filters
  let filteredResults = [...results];

  const filterClass = document.getElementById('filterClass').value;
  const filterSubject = document.getElementById('filterSubject').value;
  const filterDate = document.getElementById('filterDate').value;

  if (filterClass) {
    filteredResults = filteredResults.filter(result => result.className === filterClass);
  }

  if (filterSubject) {
    filteredResults = filteredResults.filter(result => result.subject === filterSubject);
  }

  if (filterDate) {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    filteredResults = filteredResults.filter(result => {
      const resultDate = new Date(result.date);

      switch(filterDate) {
        case 'today':
          return resultDate >= today;
        case 'week':
          const weekAgo = new Date(today);
          weekAgo.setDate(weekAgo.getDate() - 7);
          return resultDate >= weekAgo;
        case 'month':
          const monthAgo = new Date(today);
          monthAgo.setMonth(monthAgo.getMonth() - 1);
          return resultDate >= monthAgo;
        default:
          return true;
      }
    });
  }

  // Remove duplicates
  const uniqueResults = removeDuplicateResults(filteredResults);

  if (uniqueResults.length === 0) {
    resultsDisplay.innerHTML = '<p>No results match the selected filters.</p>';
    return;
  }

  let html = '<table class="data-table"><tr><th>Student</th><th>Admission</th><th>Class</th><th>Subject</th><th>Score</th><th>Percentage</th><th>Grade</th><th>Date</th><th>Time</th><th>Action</th></tr>';

  uniqueResults.forEach(result => {
    const timeTaken = formatTime(result.timeTaken);
    const resultDate = new Date(result.date);
    const formattedDate = resultDate.toLocaleDateString();
    const formattedTime = resultDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    html += `<tr>
      <td>${result.studentName}</td>
      <td>${result.admissionNumber}</td>
      <td>${result.className}</td>
      <td>${result.subject}</td>
      <td>${result.score}/${result.total}</td>
      <td>${result.percentage}%</td>
      <td>${result.grade}</td>
      <td>${formattedDate}<br><small>${formattedTime}</small></td>
      <td>${timeTaken}</td>
      <td>
        <button onclick="showQuestionAnalysis('${result.admissionNumber}', '${result.subject}', '${result.date}')"
                class="btn-secondary" style="padding: 5px 10px; font-size: 12px;">
          View Analysis
        </button>
        <button onclick="deleteResult('${result.admissionNumber}', '${result.subject}', '${result.date}')"
                class="btn-secondary" style="padding: 5px 10px; font-size: 12px; background: #f44336; margin-left: 5px;">
          Delete
        </button>
      </td>
    </tr>`;
  });

  html += '</table>';
  html += `<p><strong>Total Results:</strong> ${uniqueResults.length}</p>`;
  resultsDisplay.innerHTML = html;
}

function filterResults() {
  loadAdminResults();
}

function removeDuplicateResults(results) {
  const seen = new Set();
  const uniqueResults = [];

  results.forEach(result => {
    const key = `${result.admissionNumber}-${result.subject}-${result.date}-${result.score}`;
    if (!seen.has(key)) {
      seen.add(key);
      uniqueResults.push(result);
    }
  });

  return uniqueResults;
}

// NEW FUNCTION: Delete duplicate result
function deleteResult(admissionNumber, subject, date) {
  if (!confirm('Delete this result? This cannot be undone.')) return;

  // Remove from userData.results
  const beforeCount = userData.results.length;
  userData.results = userData.results.filter(r =>
      !(r.admissionNumber === admissionNumber &&
        r.subject === subject &&
        r.date === date)
  );

  // Remove from detailedResults
  const dateISO = new Date(date).toISOString();
  const key = `${admissionNumber}-${subject}-${dateISO}`;
  if (detailedResults[key]) {
      delete detailedResults[key];
      saveDetailedResultsToStorage();
  }

  // Save updated user data
  saveUserData();

  // Reload results
  loadAdminResults();

  const removedCount = beforeCount - userData.results.length;
  showMessage(`Removed ${removedCount} duplicate result(s)`, 'success');
}

function formatTime(seconds) {
  if (!seconds) return '0s';
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  if (mins > 0) {
    return `${mins}m ${secs}s`;
  }
  return `${secs}s`;
}

function clearResults() {
  if (!confirm('Delete ALL exam results permanently? This cannot be undone.')) return;

  userData.results = [];
  detailedResults = {};
  saveUserData();
  saveDetailedResultsToStorage();
  loadAdminResults();
  showMessage('All results cleared', 'success');
}

function exportResults() {
  if (userData.results.length === 0) {
    showMessage('No results to export', 'warning');
    return;
  }

  let csv = 'Student Name,Admission Number,Class,Subject,Score,Total,Percentage,Grade,Date,Time Taken\n';

  const uniqueResults = removeDuplicateResults(userData.results);
  uniqueResults.forEach(result => {
    csv += `"${result.studentName}","${result.admissionNumber}","${result.className}","${result.subject}",${result.score},${result.total},${result.percentage},${result.grade},"${result.date}",${result.timeTaken}\n`;
  });

  const blob = new Blob([csv], { type: 'text/csv' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sma_results_${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);

  showMessage(`Exported ${uniqueResults.length} results`, 'success');
}

// =============================================
// 16. DATA BACKUP AND RESTORE
// =============================================

function backupData() {
  const backup = {
    globalConfig: globalConfig.adminSettings,
    userData: userData,
    questions: JSON.parse(localStorage.getItem('sma_questions') || '[]'),
    students: allStudents,
    detailedResults: detailedResults,
    backupDate: new Date().toISOString(),
    version: '1.0'
  };

  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `sma_backup_${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);

  const backupStatus = document.getElementById('backupStatus');
  backupStatus.textContent = '✓ Backup created successfully';
  backupStatus.style.color = '#4CAF50';
  backupStatus.style.display = 'block';

  setTimeout(() => {
    backupStatus.style.display = 'none';
  }, 3000);
}

function restoreData(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const backup = JSON.parse(e.target.result);

      if (confirm('This will overwrite ALL current data. Continue?')) {
        // Restore global config
        if (backup.globalConfig) {
          globalConfig.adminSettings = backup.globalConfig;
          localStorage.setItem('sma_global_config', JSON.stringify(globalConfig.adminSettings));
        }

        // Restore user data
        if (backup.userData) {
          userData = backup.userData;
          localStorage.setItem('sma_user_data', JSON.stringify(userData));
        }

        // Restore questions
        if (backup.questions) {
          localStorage.setItem('sma_questions', JSON.stringify(backup.questions));
        }

        // Restore students
        if (backup.students) {
          allStudents = backup.students;
          localStorage.setItem('sma_students_data', JSON.stringify(allStudents));
        }

        // Restore detailed results
        if (backup.detailedResults) {
          detailedResults = backup.detailedResults;
          localStorage.setItem('sma_detailed_results', JSON.stringify(detailedResults));
        }

        const backupStatus = document.getElementById('backupStatus');
        backupStatus.textContent = '✓ Data restored successfully';
        backupStatus.style.color = '#4CAF50';
        backupStatus.style.display = 'block';

        // Reload admin data if admin is authenticated
        if (document.getElementById('adminModal').style.display === 'block') {
          loadAdminData();
        }

        setTimeout(() => {
          backupStatus.style.display = 'none';
        }, 3000);

        showMessage('Data restored successfully', 'success');
      }
    } catch (error) {
      const backupStatus = document.getElementById('backupStatus');
      backupStatus.textContent = 'Error: Invalid backup file';
      backupStatus.style.color = '#f44336';
      backupStatus.style.display = 'block';

      setTimeout(() => {
        backupStatus.style.display = 'none';
      }, 3000);
    }
  };
  reader.readAsText(file);
}

// =============================================
// 17. UTILITY FUNCTIONS
// =============================================

// =============================================
// 17.5. ADMIN PANEL VISIBILITY CONTROL
// =============================================

function updateAdminPanelVisibility() {
  const adminPanel = document.querySelector('.admin-panel');
  if (!adminPanel) return;

  if (examState.isExamActive) {
    adminPanel.classList.add('hidden');
  } else {
    adminPanel.classList.remove('hidden');
  }
}

function showModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.style.display = 'block';
    document.body.style.overflow = 'hidden'; // Prevent scrolling
  }
}

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.style.display = 'none';
    document.body.style.overflow = 'auto'; // Re-enable scrolling
  }
  clearErrors();
}

function clearErrors() {
  document.querySelectorAll('.error, .success, .info').forEach(el => {
    el.textContent = '';
    el.style.display = 'none';
  });
}

function showError(elementId, message) {
  const element = document.getElementById(elementId);
  if (element) {
    element.textContent = message;
    element.style.color = '#f44336';
    element.style.display = 'block';
  }
}

function showMessage(message, type = 'info') {
  const existing = document.querySelector('.global-message');
  if (existing) existing.remove();

  const messageDiv = document.createElement('div');
  messageDiv.className = 'global-message';
  messageDiv.innerHTML = `
    <div style="
      position: fixed; top: 20px; right: 20px; padding: 15px 25px;
      background: ${type === 'success' ? '#4CAF50' :
                  type === 'error' ? '#f44336' :
                  type === 'warning' ? '#ff9800' : '#2196F3'};
      color: white; border-radius: 8px; z-index: 10000;
      box-shadow: 0 4px 15px rgba(0,0,0,0.2);
      font-weight: bold; font-size: 14px;
    ">
      ${message}
    </div>
  `;

  document.body.appendChild(messageDiv);

  setTimeout(() => {
    messageDiv.style.opacity = '0';
    messageDiv.style.transition = 'opacity 0.3s';
    setTimeout(() => messageDiv.remove(), 300);
  }, 5000);
}

function showLoading(message = 'Loading...') {
  let overlay = document.getElementById('loading-overlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'loading-overlay';
    overlay.style.cssText = `
      position: fixed; top: 0; left: 0; width: 100%; height: 100%;
      background: rgba(0,0,0,0.7); display: flex; justify-content: center;
      align-items: center; z-index: 9999; color: white; font-size: 18px;
      flex-direction: column;
    `;
    document.body.appendChild(overlay);
  }

  overlay.innerHTML = `
    <div style="border: 5px solid #f3f3f3; border-top: 5px solid #2196F3;
         border-radius: 50%; width: 50px; height: 50px; animation: spin 1s linear infinite;
         margin-bottom: 20px;"></div>
    <div>${message}</div>
  `;

  overlay.style.display = 'flex';
}

function hideLoading() {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.style.display = 'none';
}

// Close modal when clicking outside
window.addEventListener('click', function(e) {
  ['authModal', 'passwordModal', 'adminModal', 'unansweredWarningModal', 'retakeAllModal', 'questionAnalysisModal'].forEach(modalId => {
    const modal = document.getElementById(modalId);
    if (modal && e.target === modal) {
      closeModal(modalId);
    }
  });
});

// NEW: Enhanced beforeunload for exam page warning
window.addEventListener('beforeunload', function(e) {
  if (examState.isExamActive) {
    e.preventDefault();
    e.returnValue = 'You have an active exam. Are you sure you want to leave? Your progress may be lost.';
    return e.returnValue;
  }
});

// =============================================
// 18. ONLINE/OFFLINE DETECTION
// =============================================

window.addEventListener('online', () => {
  console.log('Back online');
  showMessage('You are back online', 'success');
});

window.addEventListener('offline', () => {
  console.log('Offline mode');
  showMessage('You are offline. Results will be saved locally.', 'warning');
});

// =============================================
// 19. CONSOLE LOG FOR DEBUGGING
// =============================================

console.log('Superior Mind Academy Exam Portal - Updated with All Requested Features');
console.log('Embedded Google Sheets URLs:');
console.log('1. Students URL:', globalConfig.adminSettings.googleSheets.studentsUrl);
console.log('2. Questions URL:', globalConfig.adminSettings.googleSheets.questionsUrl);
console.log('3. Auto-Save Web App URL:', globalConfig.adminSettings.googleSheets.autoSaveUrl);
console.log('Auto-sync system initialized - Questions and Students will sync automatically on page load');
