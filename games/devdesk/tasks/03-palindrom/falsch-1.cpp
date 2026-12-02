#include <string>

// Ignoriert Groß-/Kleinschreibung nicht: "Anna" wird nicht erkannt
bool istPalindrom(const std::string& text) {
    std::size_t n = text.size();
    for (std::size_t i = 0; i < n / 2; ++i) {
        if (text[i] != text[n - 1 - i]) return false;
    }
    return true;
}
