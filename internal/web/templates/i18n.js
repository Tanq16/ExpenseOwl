const I18N_STORAGE_KEY = 'language';
const I18N_SUPPORTED = ['en', 'vi'];

const translations = {
    en: {
        'nav.dashboard': 'Dashboard',
        'nav.table': 'Table View',
        'nav.settings': 'Settings',
        'nav.logoAlt': 'ExpenseOwl Logo',

        'title.dashboard': 'ExpenseOwl Dashboard',
        'title.table': 'ExpenseOwl Table',
        'title.settings': 'ExpenseOwl Settings',

        'common.name': 'Name',
        'common.category': 'Category',
        'common.tags': 'Tags',
        'common.amount': 'Amount',
        'common.date': 'Date',
        'common.save': 'Save',
        'common.add': 'Add',
        'common.cancel': 'Cancel',
        'common.delete': 'Delete',
        'common.total': 'Total:',
        'common.none': 'None',
        'common.categories': 'categories',
        'common.optional': '(optional)',
        'common.reportGain': 'Report Gain',
        'common.close': 'Close',
        'common.version': 'Version:',
        'common.documentation': 'Documentation',
        'common.finished': 'Finished',

        'form.addExpense': 'Add Expense',
        'form.updateExpense': 'Update Expense',
        'form.expenseAdded': 'Expense added successfully!',
        'form.expenseUpdated': 'Expense updated successfully!',
        'form.expenseAddFailed': 'Failed to add expense',
        'form.expenseSaveFailed': 'Failed to save expense',
        'form.errorPrefix': 'Error: {message}',

        'cashflow.income': 'Income',
        'cashflow.expenses': 'Expenses',
        'cashflow.balance': 'Balance',

        'dashboard.noData': 'No expenses recorded this month.',

        'table.showAll': 'Show All Transactions',
        'table.noTransactions': 'No transactions found',
        'table.noMonthExpenses': 'No expenses recorded for this month',
        'table.loadFailed': 'Failed to load expenses',
        'table.deleteTitle': 'Delete Expense',
        'table.deleteConfirm': 'Are you sure you want to delete this expense? (cannot be undone)',
        'table.deleteFailed': 'Failed to delete expense. Please try again.',
        'table.colName': 'Name',
        'table.colCategory': 'Category',
        'table.colTags': 'Tags',
        'table.colAmount': 'Amount',
        'table.colDate': 'Date',

        'tags.create': '+ Create "{name}"',

        'interval.daily': 'Daily',
        'interval.weekly': 'Weekly',
        'interval.monthly': 'Monthly',
        'interval.yearly': 'Yearly',

        'settings.categories': 'Category Settings',
        'settings.addCategoryPlaceholder': 'Add new category',
        'settings.saveCategories': 'Save Categories',
        'settings.currency': 'Currency Settings',
        'settings.startDate': 'Start Date Settings',
        'settings.theme': 'Theme Settings',
        'settings.language': 'Language Settings',
        'settings.importExport': 'Import/Export Data',
        'settings.exportCsv': 'Export to CSV',
        'settings.importCsv': 'Import from CSV',
        'settings.importCsvOld': 'Import from ExpenseOwl v3.20-',
        'settings.importSummary': 'Import Summary',
        'settings.totalProcessed': 'Total Processed:',
        'settings.imported': 'Imported:',
        'settings.skipped': 'Skipped:',
        'settings.newCategories': 'New Categories:',
        'settings.recurring': 'Recurring Transactions',
        'settings.existingRecurring': 'Existing Recurring Transactions',
        'settings.addRecurring': 'Add Recurring Transaction',
        'settings.interval': 'Interval',
        'settings.startDateLabel': 'Start Date',
        'settings.occurrences': 'Occurrences',
        'settings.occurrencesEdit': 'Occurrences (0 for indefinite)',
        'settings.themeSystem': 'System Default',
        'settings.themeLight': 'Light',
        'settings.themeDark': 'Dark',
        'settings.langEn': 'English',
        'settings.langVi': 'Tiếng Việt',

        'settings.categoryExists': 'Category already exists',
        'settings.categoryEmpty': 'Category name cannot be empty.',
        'settings.categoryRequired': 'At least one category is required',
        'settings.categoriesSaved': 'Categories saved successfully',
        'settings.categoriesSaveFailed': 'Failed to save categories: {error}',
        'settings.categoriesSaveError': 'Error saving categories',
        'settings.categoriesLoadFailed': 'Failed to load settings',
        'settings.currencySaved': 'Currency saved successfully',
        'settings.currencySaveFailed': 'Failed to save currency',
        'settings.currencySaveError': 'Error saving currency',
        'settings.startDateSaved': 'Start date saved successfully',
        'settings.startDateSaveFailed': 'Failed to save start date',
        'settings.startDateSaveError': 'Error saving start date',
        'settings.themeUpdated': 'Theme updated successfully.',
        'settings.languageUpdated': 'Language updated successfully.',

        'settings.recurringColName': 'Name',
        'settings.recurringColAmount': 'Amount',
        'settings.recurringColCategory': 'Category',
        'settings.recurringColInterval': 'Interval',
        'settings.recurringColNext': 'Next Occurrence',
        'settings.recurringEmpty': 'No recurring expenses found.',
        'settings.recurringLoadError': 'Error loading recurring expenses.',
        'settings.recurringAdded': 'Recurring expense added successfully!',
        'settings.recurringAddFailed': 'Failed to add recurring expense',
        'settings.recurringDeleted': 'Recurring expense deleted successfully',
        'settings.recurringDeleteFailed': 'Failed to delete recurring expense',
        'settings.recurringUpdated': 'Recurring expense updated successfully',
        'settings.recurringUpdateFailed': 'Failed to update recurring expense',

        'settings.deleteRecurringTitle': 'Delete Recurring Expense',
        'settings.deleteRecurringBody': 'Do you want to delete all instances of this expense, or only future ones?',
        'settings.deleteFuture': 'Delete Future',
        'settings.deleteAll': 'Delete All',
        'settings.editRecurringTitle': 'Edit Recurring Expense',
        'settings.updateFuture': 'Update Future',
        'settings.updateAll': 'Update All',

        'settings.importing': 'Importing... this may take a while for large files.',
        'settings.importCompleted': 'Import completed!',
        'settings.importFailed': 'Failed to import CSV',
        'settings.importUnexpected': 'An unexpected error occurred during import.',
    },
    vi: {
        'nav.dashboard': 'Tổng quan',
        'nav.table': 'Bảng giao dịch',
        'nav.settings': 'Cài đặt',
        'nav.logoAlt': 'Logo ExpenseOwl',

        'title.dashboard': 'ExpenseOwl Tổng quan',
        'title.table': 'ExpenseOwl Bảng',
        'title.settings': 'ExpenseOwl Cài đặt',

        'common.name': 'Tên',
        'common.category': 'Danh mục',
        'common.tags': 'Thẻ',
        'common.amount': 'Số tiền',
        'common.date': 'Ngày',
        'common.save': 'Lưu',
        'common.add': 'Thêm',
        'common.cancel': 'Hủy',
        'common.delete': 'Xóa',
        'common.total': 'Tổng:',
        'common.none': 'Không có',
        'common.categories': 'danh mục',
        'common.optional': '(tùy chọn)',
        'common.reportGain': 'Ghi nhận thu nhập',
        'common.close': 'Đóng',
        'common.version': 'Phiên bản:',
        'common.documentation': 'Tài liệu',
        'common.finished': 'Đã kết thúc',

        'form.addExpense': 'Thêm chi tiêu',
        'form.updateExpense': 'Cập nhật chi tiêu',
        'form.expenseAdded': 'Đã thêm chi tiêu thành công!',
        'form.expenseUpdated': 'Đã cập nhật chi tiêu thành công!',
        'form.expenseAddFailed': 'Không thể thêm chi tiêu',
        'form.expenseSaveFailed': 'Không thể lưu chi tiêu',
        'form.errorPrefix': 'Lỗi: {message}',

        'cashflow.income': 'Thu nhập',
        'cashflow.expenses': 'Chi tiêu',
        'cashflow.balance': 'Số dư',

        'dashboard.noData': 'Chưa có chi tiêu nào trong tháng này.',

        'table.showAll': 'Hiện tất cả giao dịch',
        'table.noTransactions': 'Không tìm thấy giao dịch',
        'table.noMonthExpenses': 'Chưa có chi tiêu nào trong tháng này',
        'table.loadFailed': 'Không thể tải chi tiêu',
        'table.deleteTitle': 'Xóa chi tiêu',
        'table.deleteConfirm': 'Bạn có chắc muốn xóa chi tiêu này? (không thể hoàn tác)',
        'table.deleteFailed': 'Không thể xóa chi tiêu. Vui lòng thử lại.',
        'table.colName': 'Tên',
        'table.colCategory': 'Danh mục',
        'table.colTags': 'Thẻ',
        'table.colAmount': 'Số tiền',
        'table.colDate': 'Ngày',

        'tags.create': '+ Tạo "{name}"',

        'interval.daily': 'Hàng ngày',
        'interval.weekly': 'Hàng tuần',
        'interval.monthly': 'Hàng tháng',
        'interval.yearly': 'Hàng năm',

        'settings.categories': 'Cài đặt danh mục',
        'settings.addCategoryPlaceholder': 'Thêm danh mục mới',
        'settings.saveCategories': 'Lưu danh mục',
        'settings.currency': 'Cài đặt tiền tệ',
        'settings.startDate': 'Cài đặt ngày bắt đầu',
        'settings.theme': 'Cài đặt giao diện',
        'settings.language': 'Cài đặt ngôn ngữ',
        'settings.importExport': 'Nhập/Xuất dữ liệu',
        'settings.exportCsv': 'Xuất CSV',
        'settings.importCsv': 'Nhập từ CSV',
        'settings.importCsvOld': 'Nhập từ ExpenseOwl v3.20-',
        'settings.importSummary': 'Tóm tắt nhập',
        'settings.totalProcessed': 'Tổng xử lý:',
        'settings.imported': 'Đã nhập:',
        'settings.skipped': 'Bỏ qua:',
        'settings.newCategories': 'Danh mục mới:',
        'settings.recurring': 'Giao dịch định kỳ',
        'settings.existingRecurring': 'Giao dịch định kỳ hiện có',
        'settings.addRecurring': 'Thêm giao dịch định kỳ',
        'settings.interval': 'Chu kỳ',
        'settings.startDateLabel': 'Ngày bắt đầu',
        'settings.occurrences': 'Số lần',
        'settings.occurrencesEdit': 'Số lần (0 = không giới hạn)',
        'settings.themeSystem': 'Theo hệ thống',
        'settings.themeLight': 'Sáng',
        'settings.themeDark': 'Tối',
        'settings.langEn': 'English',
        'settings.langVi': 'Tiếng Việt',

        'settings.categoryExists': 'Danh mục đã tồn tại',
        'settings.categoryEmpty': 'Tên danh mục không được để trống.',
        'settings.categoryRequired': 'Cần ít nhất một danh mục',
        'settings.categoriesSaved': 'Đã lưu danh mục thành công',
        'settings.categoriesSaveFailed': 'Không thể lưu danh mục: {error}',
        'settings.categoriesSaveError': 'Lỗi khi lưu danh mục',
        'settings.categoriesLoadFailed': 'Không thể tải cài đặt',
        'settings.currencySaved': 'Đã lưu tiền tệ thành công',
        'settings.currencySaveFailed': 'Không thể lưu tiền tệ',
        'settings.currencySaveError': 'Lỗi khi lưu tiền tệ',
        'settings.startDateSaved': 'Đã lưu ngày bắt đầu thành công',
        'settings.startDateSaveFailed': 'Không thể lưu ngày bắt đầu',
        'settings.startDateSaveError': 'Lỗi khi lưu ngày bắt đầu',
        'settings.themeUpdated': 'Đã cập nhật giao diện thành công.',
        'settings.languageUpdated': 'Đã cập nhật ngôn ngữ thành công.',

        'settings.recurringColName': 'Tên',
        'settings.recurringColAmount': 'Số tiền',
        'settings.recurringColCategory': 'Danh mục',
        'settings.recurringColInterval': 'Chu kỳ',
        'settings.recurringColNext': 'Lần tiếp theo',
        'settings.recurringEmpty': 'Không có giao dịch định kỳ.',
        'settings.recurringLoadError': 'Lỗi khi tải giao dịch định kỳ.',
        'settings.recurringAdded': 'Đã thêm giao dịch định kỳ thành công!',
        'settings.recurringAddFailed': 'Không thể thêm giao dịch định kỳ',
        'settings.recurringDeleted': 'Đã xóa giao dịch định kỳ thành công',
        'settings.recurringDeleteFailed': 'Không thể xóa giao dịch định kỳ',
        'settings.recurringUpdated': 'Đã cập nhật giao dịch định kỳ thành công',
        'settings.recurringUpdateFailed': 'Không thể cập nhật giao dịch định kỳ',

        'settings.deleteRecurringTitle': 'Xóa giao dịch định kỳ',
        'settings.deleteRecurringBody': 'Bạn muốn xóa tất cả các lần, hay chỉ các lần trong tương lai?',
        'settings.deleteFuture': 'Xóa tương lai',
        'settings.deleteAll': 'Xóa tất cả',
        'settings.editRecurringTitle': 'Sửa giao dịch định kỳ',
        'settings.updateFuture': 'Cập nhật tương lai',
        'settings.updateAll': 'Cập nhật tất cả',

        'settings.importing': 'Đang nhập... tệp lớn có thể mất thời gian.',
        'settings.importCompleted': 'Nhập hoàn tất!',
        'settings.importFailed': 'Không thể nhập CSV',
        'settings.importUnexpected': 'Đã xảy ra lỗi không mong muốn khi nhập.',
    }
};

function getLanguage() {
    const stored = localStorage.getItem(I18N_STORAGE_KEY);
    return I18N_SUPPORTED.includes(stored) ? stored : 'en';
}

function setLanguage(code) {
    const lang = I18N_SUPPORTED.includes(code) ? code : 'en';
    localStorage.setItem(I18N_STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    return lang;
}

function getDateLocale() {
    return getLanguage() === 'vi' ? 'vi-VN' : 'en-US';
}

function t(key, vars) {
    const lang = getLanguage();
    let text = (translations[lang] && translations[lang][key])
        || (translations.en && translations.en[key])
        || key;
    if (vars) {
        Object.keys(vars).forEach((name) => {
            text = text.replace(new RegExp(`\\{${name}\\}`, 'g'), String(vars[name]));
        });
    }
    return text;
}

function applyI18n(root) {
    const scope = root || document;
    document.documentElement.lang = getLanguage();

    scope.querySelectorAll('[data-i18n]').forEach((el) => {
        const key = el.getAttribute('data-i18n');
        if (key) el.textContent = t(key);
    });
    scope.querySelectorAll('[data-i18n-html]').forEach((el) => {
        const key = el.getAttribute('data-i18n-html');
        if (key) el.innerHTML = t(key);
    });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        const key = el.getAttribute('data-i18n-placeholder');
        if (key) el.setAttribute('placeholder', t(key));
    });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const key = el.getAttribute('data-i18n-title');
        if (key) el.setAttribute('title', t(key));
    });
    scope.querySelectorAll('[data-i18n-tooltip]').forEach((el) => {
        const key = el.getAttribute('data-i18n-tooltip');
        if (key) el.setAttribute('data-tooltip', t(key));
    });
    scope.querySelectorAll('[data-i18n-aria-label]').forEach((el) => {
        const key = el.getAttribute('data-i18n-aria-label');
        if (key) el.setAttribute('aria-label', t(key));
    });

    const titleEl = document.querySelector('title[data-i18n]');
    if (titleEl) {
        document.title = t(titleEl.getAttribute('data-i18n'));
    }
}
