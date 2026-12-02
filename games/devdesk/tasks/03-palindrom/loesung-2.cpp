#include <algorithm>
#include <cctype>
#include <string>

bool istPalindrom(const std::string& text) {
    std::string klein;
    for (char c : text) klein += static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    std::string rueckwaerts(klein.rbegin(), klein.rend());
    return klein == rueckwaerts;
}
