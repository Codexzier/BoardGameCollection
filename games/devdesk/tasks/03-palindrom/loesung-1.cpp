#include <cctype>
#include <string>

bool istPalindrom(const std::string& text) {
    if (text.empty()) return true;
    std::size_t links = 0;
    std::size_t rechts = text.size() - 1;
    while (links < rechts) {
        char a = std::tolower(static_cast<unsigned char>(text[links]));
        char b = std::tolower(static_cast<unsigned char>(text[rechts]));
        if (a != b) return false;
        ++links;
        --rechts;
    }
    return true;
}
